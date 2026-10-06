// jobquest/src/lib/store.mjs — DB-facing orchestration on top of core.mjs.
//
// Data model per user:
//   profiles     one JSON profile (exact profile.json contract)
//   listings     one row per deduped listing; `card_json` keeps the winning
//                card so a profile edit can re-score WITHOUT a new crawl
//   crawl_state  interval + rotation cursor for async crawling
//   crawl_runs   audit trail per crawl
//
// The tracker invariant (AGENTS.md rule 2) lives in core.mergeTracker:
// user status/notes/first_seen survive every re-run; vanished listings
// become `gone`, never deleted.

import { randomBytes } from "node:crypto";
import { query, queryOne, exec, insertReturningId, migrate } from "./db.mjs";
import { build, classify, mergeTracker, isoDate } from "./core.mjs";
import { validate } from "./profile.mjs";
import { crawlPlatform, hostedPlatforms } from "./crawl.mjs";
import { hashPassword, verifyPassword } from "./auth.mjs";

const nowIso = () => new Date().toISOString();

export async function createUser(email, name, password) {
  await migrate();
  const hash = await hashPassword(password);
  const apiKey = randomBytes(24).toString("hex");
  return insertReturningId("users", ["email", "name", "pass_hash", "api_key", "created_at"],
    [String(email).toLowerCase().trim(), name || "", hash, apiKey, nowIso()]);
}

export async function findUserByEmail(email) {
  await migrate();
  return queryOne("SELECT * FROM users WHERE email = ?", [String(email || "").toLowerCase().trim()]);
}

export async function login(email, password) {
  const u = await findUserByEmail(email);
  if (!u) return null;
  return (await verifyPassword(password, u.pass_hash)) ? u : null;
}

export async function getApiKey(userId) {
  await migrate();
  const row = await queryOne("SELECT api_key FROM users WHERE id = ?", [userId]);
  return row ? row.api_key : "";
}

// ---------------------------------------------------------------- profiles

export async function getProfile(userId) {
  await migrate();
  const row = await queryOne("SELECT profile FROM profiles WHERE user_id = ?", [userId]);
  return row ? JSON.parse(row.profile) : null;
}

const UPSERT_PROFILE = `INSERT INTO profiles (user_id, profile, status, updated_at) VALUES (?, ?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET profile = excluded.profile, status = excluded.status, updated_at = excluded.updated_at`;
export async function saveProfile(userId, profile) {
  await migrate();
  const problems = validate(profile);
  await exec(UPSERT_PROFILE, [
    userId, JSON.stringify(profile),
    problems.length ? "draft" : (profile.status || "confirmed"),
    nowIso(),
  ]);
  return problems;
}

// ---------------------------------------------------------------- listings

const NUM_FIELDS = ["rank", "score", "dupe_cards", "role_score", "location_score", "level_score",
  "salary_score", "freshness_score", "industry_score", "salary_min", "salary_max", "posted_age_days"];

function coerceRow(r) {
  // pg returns BIGINT/int8 as strings; normalize numerics for JS math.
  for (const f of NUM_FIELDS) if (r[f] !== null && r[f] !== undefined) r[f] = Number(r[f]);
  return r;
}

async function loadExistingMap(userId) {
  const rows = await query("SELECT * FROM listings WHERE user_id = ?", [userId]);
  const map = new Map();
  for (const r of rows) map.set(r.key, coerceRow(r));
  return map;
}

const LISTING_UPSERT = `INSERT INTO listings (user_id, key, rank, listing_id, platform, company, title, location, scope,
   seniority, salary_min, salary_max, salary_text, employment_type, posted_age_days, also_on,
   dupe_cards, score, role_score, location_score, level_score, salary_score, freshness_score,
   industry_score, score_reasons, auto_reason, apply_url, card_json, status, user_status, notes,
   first_seen, last_seen)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT (user_id, key) DO UPDATE SET
   rank=excluded.rank, listing_id=excluded.listing_id, platform=excluded.platform, company=excluded.company,
   title=excluded.title, location=excluded.location, scope=excluded.scope,
   seniority=excluded.seniority, salary_min=excluded.salary_min, salary_max=excluded.salary_max,
   salary_text=excluded.salary_text, employment_type=excluded.employment_type,
   posted_age_days=excluded.posted_age_days, also_on=excluded.also_on,
   dupe_cards=excluded.dupe_cards, score=excluded.score, role_score=excluded.role_score,
   location_score=excluded.location_score, level_score=excluded.level_score,
   salary_score=excluded.salary_score, freshness_score=excluded.freshness_score,
   industry_score=excluded.industry_score, score_reasons=excluded.score_reasons,
   auto_reason=excluded.auto_reason, apply_url=excluded.apply_url, card_json=excluded.card_json,
   status=excluded.status, user_status=excluded.user_status, notes=excluded.notes,
   last_seen=excluded.last_seen`;

/**
 * Score stored cards + fresh crawl cards together, dedupe across portals,
 * merge with the user's tracker state, upsert. This is the only writer of
 * `listings` rows — one code path for crawl, import, and re-score.
 */
export async function recomputeAndStore(userId, profile, { newCardsByPlatform = {}, today = new Date() } = {}) {
  await migrate();
  const existing = await loadExistingMap(userId);

  // Cards: this run's crawl wins per listing_id; every other stored card re-enters
  // so a profile edit (empty newCardsByPlatform) still re-scores the whole pool.
  const freshIds = new Set();
  for (const [plat, cards] of Object.entries(newCardsByPlatform)) {
    for (const c of cards || []) freshIds.add(c.id ? `${plat}:${c.id}` : `${plat}:${isoDate(today)}:noid:${c.url}`);
  }
  const cardsByPlatform = {};
  for (const r of existing.values()) {
    if (!r.card_json) continue;
    if (freshIds.has(r.listing_id)) continue; // superseded by this run's card
    try {
      (cardsByPlatform[r.platform] ||= []).push(JSON.parse(r.card_json));
    } catch { /* unparseable card: the row still carries its display fields */ }
  }
  for (const [plat, cards] of Object.entries(newCardsByPlatform)) {
    (cardsByPlatform[plat] ||= []).push(...(cards || []));
  }

  const { cfg, rows } = build(profile, cardsByPlatform, today);
  const buckets = classify(rows, cfg);
  const merged = mergeTracker(existing, buckets, today);

  for (const r of merged.rows) {
    await exec(LISTING_UPSERT, [
      userId, r.key, r.rank || 0, r.listing_id, r.platform, r.company, r.title, r.location, r.scope,
      r.seniority, r.salary_min, r.salary_max, r.salary_text, r.employment_type,
      r.posted_age_days, r.also_on, r.dupe_cards, r.score, r.role_score, r.location_score,
      r.level_score, r.salary_score, r.freshness_score, r.industry_score, r.score_reasons,
      r.auto_reason, r.apply_url, r.card_json || "", r.status, r.user_status, r.notes,
      r.first_seen, r.last_seen,
    ]);
  }

  const beforeKeys = new Set(existing.keys());
  const added = merged.rows.filter((r) => !beforeKeys.has(r.key)).length;
  return { rows: merged.rows, added, carried: merged.carried, cfg };
}

// ---------------------------------------------------------------- crawl state/runs

export async function getCrawlState(userId) {
  await migrate();
  let st = await queryOne("SELECT * FROM crawl_state WHERE user_id = ?", [userId]);
  if (!st) {
    await exec(
      "INSERT INTO crawl_state (user_id, interval_minutes, rotation, last_crawl_at, next_crawl_at, last_error) VALUES (?,?,?,?,?,?)",
      [userId, 720, 0, "", "", ""],
    );
    st = await queryOne("SELECT * FROM crawl_state WHERE user_id = ?", [userId]);
  }
  return st;
}

export async function setCrawlInterval(userId, minutes) {
  await migrate();
  await getCrawlState(userId); // ensure row exists
  const clamped = Math.min(Math.max(Number(minutes) || 720, 60), 10080);
  await exec("UPDATE crawl_state SET interval_minutes = ? WHERE user_id = ?", [clamped, userId]);
  return clamped;
}

async function finishCrawlState(userId, errors) {
  const st = await getCrawlState(userId);
  await exec(
    "UPDATE crawl_state SET rotation = rotation + 1, last_crawl_at = ?, next_crawl_at = ?, last_error = ? WHERE user_id = ?",
    [nowIso(), new Date(Date.now() + Number(st.interval_minutes) * 60000).toISOString(),
      errors.slice(0, 3).join(" | "), userId],
  );
}

export async function listRuns(userId, limit = 20) {
  await migrate();
  const rows = await query("SELECT * FROM crawl_runs WHERE user_id = ? ORDER BY started_at DESC LIMIT ?", [userId, limit]);
  return rows.map(coerceRow);
}

/**
 * One crawl pass for a user. `stagger` (cron default) crawls ONE platform per
 * tick, rotating through hostedPlatforms() — keeps each serverless invocation
 * well under Vercel Hobby's 60s wall; every portal is covered within 4 ticks.
 * The manual button uses the same stagger; `platforms` forces a specific set.
 */
export async function runUserCrawl(userId, { platforms = null, stagger = false } = {}) {
  const profile = await getProfile(userId);
  if (!profile) throw new Error("profile belum ada — unggah CV dulu");
  const started = nowIso();
  const newCards = {};
  const errors = [];
  const st = await getCrawlState(userId);
  const rotation = Number(st.rotation) || 0;
  const firstEver = !st.last_crawl_at;

  let targets = (platforms || hostedPlatforms()).filter((p) => p !== "jobstreet");
  if (stagger && !platforms && targets.length > 1) targets = [targets[rotation % targets.length]];
  for (const platform of targets) {
    try {
      const res = await crawlPlatform(platform, profile, { offset: rotation, fresh: firstEver });
      newCards[platform] = res.cards;
      for (const e of res.errors) errors.push(`${platform}: ${e}`);
    } catch (e) {
      errors.push(`${platform}: ${e.message}`);
    }
  }

  const { rows, added, carried } = await recomputeAndStore(userId, profile, { newCardsByPlatform: newCards });
  await finishCrawlState(userId, errors);
  const totalSeen = Object.values(newCards).reduce((s, c) => s + c.length, 0);
  await insertReturningId("crawl_runs",
    ["user_id", "started_at", "finished_at", "status", "platforms", "cards_added", "cards_seen", "error"],
    [userId, started, nowIso(),
      targets.length && totalSeen === 0 && errors.length ? "error" : "done",
      targets.join(","), added, totalSeen, errors.slice(0, 5).join(" | ")]);
  return { added, total: rows.length, carried, errors, seen: totalSeen, platform: targets.join(",") };
}

/**
 * Import the local browser pipeline's raw/<platform>.json verbatim (jobstreet,
 * or any portal the user prefers to sweep with their logged-in Chrome).
 * Input = sweep.js output: [{kw, loc, cards: [...]}].
 */
export async function importRawPages(userId, platform, pages) {
  const profile = await getProfile(userId);
  if (!profile) throw new Error("profile belum ada — unggah CV dulu");
  if (!Array.isArray(pages)) throw new Error("body harus array halaman sweep (raw/<platform>.json)");
  const cards = [];
  for (const page of pages) {
    if (!page || !Array.isArray(page.cards)) continue;
    for (const c of page.cards) {
      const cc = { ...c };
      if (cc.loc === undefined) cc.loc = page.loc || "";
      cc.source = cc.source || platform;
      cards.push(cc);
    }
  }
  const res = await recomputeAndStore(userId, profile, { newCardsByPlatform: { [platform]: cards } });
  return { seen: cards.length, added: res.added, total: res.rows.length };
}

/** Re-score everything from stored cards after a profile edit (no network). */
export async function rescoreFromStored(userId, profile) {
  return recomputeAndStore(userId, profile, { newCardsByPlatform: {} });
}

// ---------------------------------------------------------------- UI reads

export async function listListings(userId, { scope = "suggested", platform = "", search = "", status = "", limit = 60, offset = 0 } = {}) {
  await migrate();
  const where = ["user_id = ?"];
  const params = [userId];
  if (scope === "suggested") where.push("status = 'to-apply' AND rank > 0");
  else if (scope === "backlog") where.push("status = 'backlog'");
  else if (scope === "excluded") where.push("status = 'excluded'");
  else if (scope === "gone") where.push("status = 'gone'");
  else if (scope === "tracked") where.push("status IN ('applied','interview','offer','rejected','dismissed','shortlist')");
  else if (scope === "allowlist") where.push("scope = 'allowlist' AND status <> 'excluded'");
  else if (scope === "outside") where.push("scope IN ('jakarta-lain','luar-dki') AND status <> 'excluded'");
  // scope === "all" adds nothing

  if (status) { where.push("status = ?"); params.push(status); }
  if (platform) { where.push("platform = ?"); params.push(platform); }
  if (search) {
    where.push("(lower(title) LIKE ? OR lower(company) LIKE ? OR lower(location) LIKE ?)");
    const like = `%${String(search).toLowerCase()}%`;
    params.push(like, like, like);
  }
  const whereSql = where.join(" AND ");
  const rows = await query(
    `SELECT * FROM listings WHERE ${whereSql} ORDER BY CASE WHEN rank = 0 THEN 1 ELSE 0 END, rank ASC, score DESC, last_seen DESC LIMIT ? OFFSET ?`,
    [...params, Number(limit) || 60, Number(offset) || 0],
  );
  const totalRow = await queryOne(`SELECT COUNT(*) AS c FROM listings WHERE ${whereSql}`, params);
  return { rows: rows.map(coerceRow), total: Number(totalRow?.c || 0) };
}

export async function statusCounts(userId) {
  await migrate();
  const rows = await query("SELECT status, COUNT(*) AS c FROM listings WHERE user_id = ? GROUP BY status", [userId]);
  const out = {};
  for (const r of rows) out[r.status] = Number(r.c);
  return out;
}

const USER_STATUSES = new Set(["", "applied", "interview", "offer", "rejected", "dismissed", "shortlist",
  "to-apply", "backlog", "excluded", "gone"]);

export async function setListingStatus(userId, key, status, notes) {
  await migrate();
  if (!USER_STATUSES.has(status)) throw new Error("status tidak dikenal: " + status);
  if (status === "") {
    // "reset to auto": drop the user pin; the computed status stays until the
    // next crawl/merge re-derives it (mergeTracker rewrites auto rows anyway).
    await exec("UPDATE listings SET user_status = ''" + (notes !== undefined ? ", notes = ?" : "") + " WHERE user_id = ? AND key = ?",
      notes !== undefined ? [String(notes).slice(0, 2000), userId, key] : [userId, key]);
    return;
  }
  if (notes !== undefined) {
    await exec("UPDATE listings SET user_status = ?, status = ?, notes = ? WHERE user_id = ? AND key = ?",
      [status, status, String(notes).slice(0, 2000), userId, key]);
  } else {
    await exec("UPDATE listings SET user_status = ?, status = ? WHERE user_id = ? AND key = ?",
      [status, status, userId, key]);
  }
}

export async function deleteListing(userId, key) {
  await migrate();
  await exec("DELETE FROM listings WHERE user_id = ? AND key = ?", [userId, key]);
}

/** Users whose crawl interval has elapsed (cron picks these up). */
export async function dueUserIds(nowMs = Date.now()) {
  await migrate();
  const iso = new Date(nowMs).toISOString();
  const rows = await query(
    "SELECT user_id FROM crawl_state WHERE next_crawl_at = '' OR next_crawl_at <= ? LIMIT 10", [iso]);
  return rows.map((r) => Number(r.user_id));
}

