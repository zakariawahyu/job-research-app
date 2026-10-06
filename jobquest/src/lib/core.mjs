// jobquest/src/lib/core.mjs — scoring/dedupe core, a line-for-line port of
// job-apply/scripts/build_listings.py (norm, matchers, canon_url,
// cfg_from_profile, parse_salary/age, score_listing, build, classify).
// Pure functions; the DB layer and UI read it through store.mjs / crawl.mjs.
//
// Semantics deliberately identical to the Python pipeline, including the
// pinned regressions (see core.test.mjs):
//   * terms folding to empty must not match everything (CJK goes raw-only)
//   * short terms match at word start only ("erp" must not hit "int-erp-reter")
//   * employerless postings never merge with each other
//   * dedupe keeps the cheapest apply path (lowest PLATFORM_PREF)

export const PLATFORMS = ["jobstreet", "glints", "dealls", "kalibrr", "linkedin"];

// Apply-path preference: lowest cost first, used to pick the winner when the same
// job is advertised on several portals.
export const PLATFORM_PREF = { glints: 0, dealls: 1, kalibrr: 2, jobstreet: 3, linkedin: 4 };

// statuses computed from scoring; anything else was set by the user and is preserved
export const AUTO_STATUSES = new Set(["to-apply", "backlog", "excluded", "gone"]);

// placeholder used when a portal hides the employer; such rows must never be merged
export const ANON_COMPANY = "(tidak dicantumkan)";

const TRACKING_PARAMS = new Set([
  "type", "ref", "origin", "sol", "trk", "trackingid", "sourcetrackingid",
  "traceinfo", "utm_source", "utm_medium", "utm_campaign", "utm_content",
  "utm_term", "utm_referrer", "utm_id", "gclid", "fbclid",
]);

const SALARY_RE = /([\d]{1,3}(?:[.,]\d{3})+)/;
const AGE_RE_DAYS = /(\d+)\s*(hari|day|days|d)\b/;
const AGE_RE_MORE = /lebih dari (\d+) hari/;
const AGE_RE_WEEKS = /(\d+)\s*(minggu|week|weeks|w)\b/;
const AGE_RE_MONTHS = /(\d+)\s*(bulan|month|months|mo)\b/;
const ISO_RE = /(\d{4})-(\d{2})-(\d{2})/;
const CLOSING_RE = /segera ditutup|closed|ditutup/;

// --------------------------------------------------------------------------- text

export function norm(s) {
  // ASCII-fold, lowercase, drop punctuation: the form every keyword match uses.
  return String(s == null ? "" : s)
    .normalize("NFKD")
    .replace(/[^\u0000-\u007F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .trim();
}

export function normTerms(xs) {
  return (xs || []).filter(Boolean).map(norm).filter(Boolean);
}

export function splitTerms(xs) {
  // (normalized, raw-only): terms like "中文" fold to nothing; keeping them as
  // "" would make `"" in blob` true for every listing, and an empty regex
  // alternative matches anything.
  const normalized = [];
  const rawOnly = [];
  for (const x of xs || []) {
    if (!x) continue;
    const n = norm(x);
    if (n) normalized.push(n);
    else rawOnly.push(String(x).toLowerCase());
  }
  return [normalized, rawOnly];
}

// Terms shorter than this are matched at a word start instead of anywhere.
const WORD_START_BELOW = 5;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildMatcher(terms) {
  // Long terms keep substring semantics on purpose: stems must still match
  // ("logistic" -> "logistics", "ekspor" -> "ekspornya"). Short terms are the
  // dangerous ones, so they are anchored at a word start.
  const uniq = [...new Set(terms)];
  const short = uniq.filter((t) => t.length < WORD_START_BELOW).sort((a, b) => b.length - a.length);
  const long = uniq.filter((t) => t.length >= WORD_START_BELOW);
  const rx = short.length ? new RegExp("\\b(?:" + short.map(escapeRegExp).join("|") + ")") : null;
  return [long, rx];
}

export function matchAny(matcher, ...texts) {
  const [long, rx] = matcher;
  for (const t of long) for (const x of texts) if (x.includes(t)) return true;
  return Boolean(rx) && texts.some((x) => rx.test(x));
}

export function countHits(matcher, text) {
  const [long, rx] = matcher;
  let n = 0;
  for (const t of long) if (text.includes(t)) n += 1;
  if (rx) {
    const found = text.match(new RegExp(rx.source, "g"));
    n += found ? new Set(found).size : 0;
  }
  return n;
}

export function termHits(terms, blobN, blobRaw, titleN) {
  const [matcher, rawOnly] = terms;
  return matchAny(matcher, blobN, titleN) || rawOnly.some((k) => blobRaw.includes(k));
}

export function normKey(s) {
  // dedupe key for company names: legal-form noise removed
  let t = norm(s);
  t = t.replace(/\b(pt|cv|tbk|persero|limited|ltd|inc|indonesia)\b/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

function enc(s) {
  // application/x-www-form-urlencoded (urlencode), same as python
  return encodeURIComponent(String(s)).replace(/%20/g, "+");
}

export function canonUrl(url) {
  // Stable identity for an apply URL: no fragment, no tracking params, sorted query.
  const s = String(url || "").trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return s;
  }
  const path = u.pathname.replace(/\/+$/, "");
  const pairs = [...u.searchParams.entries()]
    .filter(([, v]) => v !== "")
    .filter(([k]) => !TRACKING_PARAMS.has(k.toLowerCase()))
    .sort(([ka, va], [kb, vb]) => (ka < kb ? -1 : ka > kb ? 1 : va < vb ? -1 : va > vb ? 1 : 0));
  const query = pairs.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&");
  return `${u.protocol.toLowerCase()}//${u.host.toLowerCase()}${path}${query ? "?" + query : ""}`;
}

// ------------------------------------------------------------------ profile-driven

export function cfgFromProfile(p) {
  // Flatten the profile into the lexicon + thresholds the scorer reads.
  const geo = p.geo || {};
  const sal = p.salary || {};
  const thr = p.thresholds || {};
  const role = p.role || {};
  const level = p.level || {};
  return {
    allow_suburbs: normTerms(geo.suburbs),
    allow_cities: normTerms(geo.cities),
    dki_cities: normTerms(geo.other_cities),
    geo_exclude: normTerms(geo.exclude_patterns).join("|"),
    salary_min: sal.min || 0,
    salary_max: sal.max || 0,
    salary_ceiling: sal.max_reasonable || (sal.max || 0) * 2,
    strong: buildMatcher(normTerms(role.strong_keywords)),
    weak: buildMatcher(normTerms(role.weak_keywords)),
    salesish: buildMatcher(normTerms(role.sales_exclusions)),
    level_staff: buildMatcher(normTerms(level.staff)),
    level_sup: buildMatcher(normTerms(level.supervisor)),
    level_mgr: buildMatcher(normTerms(level.manager)),
    industry_hints: buildMatcher(normTerms(p.industry_hints)),
    exclude_terms: Object.fromEntries(
      Object.entries(p.exclude_terms || {}).map(([k, v]) => {
        const [n, r] = splitTerms(v);
        return [k, [buildMatcher(n), r]];
      }),
    ),
    min_role: thr.min_role_score ?? 15,
    top_n: thr.top_n ?? 40,
    fresh_good: thr.fresh_days_good ?? 14,
    fresh_ok: thr.fresh_days_ok ?? 30,
    max_exp: thr.max_required_experience ?? 5,
  };
}

// ------------------------------------------------------------------------ parsing

export function parseSalary(text, lo, hi) {
  if (typeof lo === "number" && typeof hi === "number" && lo && hi) return [lo, hi];
  const nums = [];
  const rx = new RegExp(SALARY_RE.source, "g");
  let m;
  while ((m = rx.exec(String(text || "")))) {
    const v = parseInt(m[1].replace(/[.,]/g, ""), 10);
    if (1_000_000 <= v && v <= 200_000_000) nums.push(v);
    if (m.index === rx.lastIndex) rx.lastIndex += 1;
  }
  if (nums.length >= 2) return [Math.min(...nums), Math.max(...nums)];
  if (nums.length === 1) return [nums[0], nums[0]];
  return null;
}

export function parseAge(text, days, today = new Date()) {
  // Posting age in days. Numeric fields win; multilingual relative text is fallback.
  // Deliberately does not match minute/hour phrases: some portals expose recruiter
  // activity in the same field and reading that as fresh would inflate scoring.
  if (typeof days === "number" && days >= 0) return Math.trunc(days);
  const t = String(text || "").toLowerCase();
  let m = AGE_RE_MORE.exec(t);
  if (m) return parseInt(m[1], 10) + 1;
  m = AGE_RE_DAYS.exec(t);
  if (m) return parseInt(m[1], 10);
  m = AGE_RE_WEEKS.exec(t);
  if (m) return parseInt(m[1], 10) * 7;
  m = AGE_RE_MONTHS.exec(t);
  if (m) return parseInt(m[1], 10) * 30;
  m = ISO_RE.exec(t);
  if (m) {
    const a = Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    const nowUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.max(0, Math.round((nowUtc - a) / 86400000));
  }
  return null;
}

export function cardDetail(c) {
  // Description-ish blob plus the structured hints a portal may expose.
  const parts = [
    c.title || "", c.company || "", c.text || "",
    c.detailedText || "", c.description || "",
    c.qualifications || "", (c.skills || []).join(" "),
    c.industry || "", c.category || "", c.function || "",
    c.jobSource || "", c.source || "",
  ];
  return parts.map((x) => String(x)).join(" ").toLowerCase();
}

export function employmentType(c) {
  const vals = [];
  for (const k of ["employmentType", "job_type", "workTypes", "workplaceType", "work_arrangement", "type", "tenure"]) {
    const v = c[k];
    if (Array.isArray(v)) vals.push(...v.filter(Boolean).map(String));
    else if (v) vals.push(String(v));
  }
  const out = [];
  for (const v of vals) if (!out.includes(v)) out.push(v);
  return out.slice(0, 3).join(" / ");
}

// ------------------------------------------------------------------------ scoring

export function scoreListing(c, platform, cfg, today = new Date()) {
  const title = String(c.title || "").trim();
  const url = String(c.url || "").trim();
  if (!title || !url) return null;
  const blobRaw = cardDetail(c);
  const blob = norm(blobRaw);
  const t = norm(title);
  const locRaw = String(c.loc || c.page_loc || "").trim();
  const loc = norm(locRaw);
  const reasons = [];

  const strongTitle = matchAny(cfg.strong, t);
  const weakTitle = matchAny(cfg.weak, t);
  const strongAny = matchAny(cfg.strong, blob);
  let role;
  if (strongTitle) { role = 30; reasons.push("peran: keyword EXIM di judul"); }
  else if (weakTitle && strongAny) { role = 22; reasons.push("peran: judul logistik/admin + deskripsi EXIM"); }
  else if (weakTitle) { role = 15; reasons.push("peran: logistik/admin (tanpa istilah EXIM)"); }
  else if (strongAny) { role = 10; reasons.push("peran: EXIM hanya di deskripsi"); }
  else { role = 0; reasons.push("peran: tidak ada kecocokan EXIM"); }
  if (role > 0 && matchAny(cfg.salesish, t)) {
    role = Math.min(role, 10);
    reasons.push("peran: fungsi sales/marketing, bukan dokumentasi EXIM");
  }
  if (role < cfg.min_role) reasons.push(`peran: di bawah ambang relevansi (${cfg.min_role})`);

  let location;
  if (cfg.allow_suburbs.some((s) => loc.includes(s))) {
    location = 25; reasons.push(`lokasi: ${locRaw || "?"} (allowlist kecamatan)`);
  } else if (cfg.allow_cities.some((ci) => loc.includes(ci))) {
    location = 25; reasons.push(`lokasi: ${locRaw} (kota allowlist)`);
  } else if (cfg.dki_cities.some((ci) => loc.includes(ci))) {
    location = 10; reasons.push(`lokasi: ${locRaw} (DKI di luar allowlist)`);
  } else {
    location = 0; reasons.push(`lokasi: ${locRaw || "?"} (luar cakupan)`);
  }

  let level, levelKind;
  if (matchAny(cfg.level_mgr, t)) { level = 0; levelKind = "manager"; reasons.push("level: manager/head"); }
  else if (matchAny(cfg.level_sup, t)) { level = 10; levelKind = "supervisor"; reasons.push("level: supervisor/asst manager"); }
  else if (matchAny(cfg.level_staff, t)) { level = 15; levelKind = "staff"; reasons.push("level: staff/officer/specialist"); }
  else { level = 10; levelKind = ""; reasons.push("level: tidak eksplisit, asumsi staff"); }

  const salaryText = c.salary || c.salary_text || "";
  const salary = parseSalary(
    typeof salaryText === "string" ? salaryText : "",
    typeof c.salary_min === "number" ? c.salary_min : null,
    typeof c.salary_max === "number" ? c.salary_max : null,
  );
  let salaryScore;
  if (salary === null) { salaryScore = 10; reasons.push("gaji: tidak dicantumkan"); }
  else {
    const [lo, hi] = salary;
    const jt = (v) => v / 1e6;
    if (hi < cfg.salary_min) { salaryScore = 3; reasons.push(`gaji: ${jt(lo).toFixed(0)}-${jt(hi).toFixed(0)} jt di bawah target`); }
    else if (lo > cfg.salary_ceiling) { salaryScore = 5; reasons.push(`gaji: ${jt(lo).toFixed(0)}-${jt(hi).toFixed(0)} jt jauh di atas target`); }
    else { salaryScore = 10; reasons.push(`gaji: ${jt(lo).toFixed(0)}-${jt(hi).toFixed(0)} jt (overlap ${jt(cfg.salary_min).toFixed(0)}-${jt(cfg.salary_max).toFixed(0)} jt)`); }
  }

  const age = parseAge(
    c.date || c.postedAt || c.posted_at || "",
    typeof c.posted_age_days === "number" ? c.posted_age_days : typeof c.postedAgeDays === "number" ? c.postedAgeDays : null,
    today,
  );
  let fresh;
  if (age === null) { fresh = 6; reasons.push("kesegaran: tanggal tidak terbaca"); }
  else if (age <= cfg.fresh_good) { fresh = 10; reasons.push(`kesegaran: ${age} hari`); }
  else if (age <= cfg.fresh_ok) { fresh = 6; reasons.push(`kesegaran: ${age} hari`); }
  else { fresh = 2; reasons.push(`kesegaran: ${age} hari`); }

  const ind = countHits(cfg.industry_hints, blob);
  const industry = ind >= 2 ? 10 : 4;
  reasons.push(ind >= 2 ? "industri: logistik/EXIM/trading" : "industri: tidak spesifik logistik");

  const score = role + location + level + salaryScore + fresh + industry;

  const excluded = [];
  for (const [label, terms] of Object.entries(cfg.exclude_terms)) {
    if (termHits(terms, blob, blobRaw, t)) excluded.push(`${label} disyaratkan`);
  }
  const expMin = c.exp_min ?? c.minYearsOfExperience ?? null;
  if (typeof expMin === "number" && expMin > cfg.max_exp) excluded.push(`butuh pengalaman ${expMin}+ tahun`);
  const closure = `${c.date || ""} ${c.text || ""} ${c.detailedText || ""}`;
  if (CLOSING_RE.test(closure.toLowerCase())) excluded.push("lowongan ditandai segera ditutup/closed");
  if (location === 0 && score < 70) excluded.push("lokasi di luar allowlist dan skor <70");
  if (cfg.geo_exclude) {
    const rx = new RegExp(cfg.geo_exclude);
    if (rx.test(loc)) excluded.push(`lokasi di luar cakupan (${locRaw})`);
    else if (rx.test(norm(c.company || ""))) excluded.push(`nama perusahaan/area menyebut lokasi di luar cakupan (${c.company})`);
  }

  return {
    platform,
    title,
    company: String(c.company || "").trim() || ANON_COMPANY,
    location: locRaw,
    salary_text: typeof salaryText === "string" ? salaryText.trim() : "",
    salary,
    age,
    url,
    canon: canonUrl(url),
    listing_id: c.id ? `${platform}:${c.id}` : `${platform}:${canonUrl(url)}`,
    employment_type: employmentType(c),
    seniority: levelKind,
    score,
    role_score: role,
    location_score: location,
    level_score: level,
    salary_score: salaryScore,
    freshness_score: fresh,
    industry_score: industry,
    reasons,
    excluded,
    card: c, // kept so a profile edit can re-score from the stored card JSON
  };
}

export function build(profile, cardsByPlatform, today = new Date()) {
  const cfg = cfgFromProfile(profile);
  const listings = [];
  for (const plat of PLATFORMS) {
    for (const c of cardsByPlatform[plat] || []) {
      const rec = scoreListing(c, plat, cfg, today);
      if (rec) listings.push(rec);
    }
  }

  // Dedupe across portals: keep the cheapest apply path, record the alternates.
  // Postings with no company name must never merge with each other: they are
  // distinct jobs that happen to share a title, and collapsing them silently
  // drops real listings.
  const groups = new Map();
  for (const r of listings) {
    const key = r.company === ANON_COMPANY
      ? ANON_COMPANY + "\u0000" + r.listing_id
      : normKey(r.company) + "\u0000" + normKey(r.title);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const deduped = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) =>
      (PLATFORM_PREF[a.platform] ?? 9) - (PLATFORM_PREF[b.platform] ?? 9) || b.score - a.score);
    const keep = rows[0];
    keep.also_on = [...new Set(rows.slice(1).map((r) => r.platform).filter((p) => p !== keep.platform))]
      .sort().join(", ");
    keep.dupe_cards = rows.length;
    deduped.push(keep);
  }
  deduped.sort((a, b) => b.score - a.score || (a.company < b.company ? -1 : a.company > b.company ? 1 : 0));
  return { cfg, rows: deduped };
}

export function classify(rows, cfg) {
  for (const r of rows) {
    r.scope = r.location_score === 25 ? "allowlist"
      : r.location_score === 10 ? "jakarta-lain" : "luar-dki";
  }
  const relevant = rows.filter((r) => !r.excluded.length && r.role_score >= cfg.min_role);
  const buckets = {
    "to-apply": relevant.filter((r) => r.scope === "allowlist"),
    "jakarta-other": relevant.filter((r) => r.scope === "jakarta-lain"),
    "luar-dki": relevant.filter((r) => r.scope === "luar-dki"),
    offrole: rows.filter((r) => !r.excluded.length && r.role_score < cfg.min_role),
    excluded: rows.filter((r) => r.excluded.length),
  };
  for (const k of Object.keys(buckets)) {
    buckets[k].sort((a, b) => b.score - a.score || (a.company < b.company ? -1 : a.company > b.company ? 1 : 0));
  }
  buckets["to-apply-rest"] = buckets["to-apply"].slice(cfg.top_n);
  buckets["to-apply"] = buckets["to-apply"].slice(0, cfg.top_n);
  return buckets;
}

/**
 * Tracker merge (the listings.csv semantics of write_csv/new_row):
 * user-set status and notes win over recomputed status; auto statuses
 * (to-apply/backlog/excluded/gone) are recomputed every run; a listing that
 * vanished from the crawl is carried as `gone`, never dropped.
 */
export function mergeTracker(existing, buckets, today) {
  const todayStr = isoDate(today);
  const rowsByKey = new Map(); // key = canon || listing_id
  const matched = new Set();
  let rank = 0;

  const put = (r, status, rankVal, autoReason) => {
    const key = r.canon || r.listing_id;
    matched.add(key);
    const old = existing.get(key) || existing.get(r.listing_id) || {};
    const userStatus = old.user_status && !AUTO_STATUSES.has(old.user_status) ? old.user_status : "";
    rowsByKey.set(key, {
      key,
      listing_id: r.listing_id,
      rank: rankVal,
      score: r.score,
      status: userStatus || status,
      user_status: userStatus,
      platform: r.platform,
      company: r.company,
      title: r.title,
      location: r.location,
      scope: r.scope,
      seniority: r.seniority,
      salary_min: r.salary ? r.salary[0] : null,
      salary_max: r.salary ? r.salary[1] : null,
      salary_text: r.salary_text,
      employment_type: r.employment_type,
      posted_age_days: r.age,
      also_on: r.also_on || "",
      dupe_cards: r.dupe_cards || 1,
      role_score: r.role_score,
      location_score: r.location_score,
      level_score: r.level_score,
      salary_score: r.salary_score,
      freshness_score: r.freshness_score,
      industry_score: r.industry_score,
      score_reasons: r.reasons.join("; "),
      auto_reason: autoReason,
      apply_url: r.url,
      card_json: r.card ? JSON.stringify(r.card) : (old.card_json || ""),
      notes: old.notes || "",
      first_seen: old.first_seen || todayStr,
      last_seen: todayStr,
    });
  };

  for (const r of buckets["to-apply"]) {
    rank += 1;
    put(r, "to-apply", rank, "");
  }
  const restBuckets = [
    ["to-apply-rest", "backlog", "di luar top-N pass pertama"],
    ["jakarta-other", "backlog", "relevan tapi lokasi di luar allowlist (DKI lain)"],
    ["luar-dki", "backlog", "relevan tapi lokasi di luar DKI"],
    ["offrole", "backlog", "peran di bawah ambang relevansi"],
    ["excluded", "excluded", ""],
  ];
  for (const [bk, status, reason] of restBuckets) {
    for (const r of buckets[bk] || []) {
      put(r, status, 0, status === "excluded" ? r.excluded.join("; ") : reason);
    }
  }

  // carried rows: tracked before, absent now -> status gone (unless user-pinned)
  let carried = 0;
  for (const [key, old] of existing) {
    if (matched.has(key)) continue;
    const userStatus = old.user_status && !AUTO_STATUSES.has(old.user_status) ? old.user_status : "";
    rowsByKey.set(key, {
      ...old,
      key,
      rank: 0,
      status: userStatus || "gone",
      user_status: userStatus,
      auto_reason: "sudah tidak muncul di crawl terakhir",
    });
    carried += 1;
  }

  const rows = [...rowsByKey.values()];
  rows.sort((a, b) => a.rank && b.rank ? a.rank - b.rank : a.rank ? -1 : b.rank ? 1 : b.score - a.score);
  return { rows, carried };
}

export function isoDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
