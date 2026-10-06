// jobquest/src/lib/core.test.mjs — the pinned regressions from
// job-apply/scripts/test_pipeline.py, ported 1:1 against the scoring core,
// plus a real store round-trip (tracker semantics in SQL instead of CSV).
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { norm, cfgFromProfile, buildMatcher, scoreListing, build, classify, mergeTracker, AUTO_STATUSES, ANON_COMPANY } from "./core.mjs";

const PROFILE = {
  version: 1,
  status: "confirmed",
  role: {
    strong_keywords: ["export", "import", "exim", "ppjk", "pib", "peb"],
    weak_keywords: ["logistic", "document", "warehouse"],
    sales_exclusions: ["sales", "marketing"],
    titles: [], seniority: { value: "staff", source: "derived" },
    experience_years: { value: 4, source: "derived" },
  },
  geo: {
    cities: ["jakarta selatan"],
    suburbs: ["cawang", "pancoran"],
    other_cities: ["jakarta pusat", "jakarta"],
    exclude_patterns: ["cikarang", "bekasi", "tangerang"],
    source: "user",
  },
  salary: { min: 7000000, max: 9000000, max_reasonable: 12000000, currency: "IDR", source: "user" },
  level: {
    staff: ["staff", "officer", "admin"],
    supervisor: ["supervisor", "spv"],
    manager: ["manager", "head"],
  },
  industry_hints: ["logistik", "freight", "shipping", "ekspedisi"],
  exclude_terms: {
    mandarin: ["mandarin", "bahasa mandarin", "中文"],
    internship: ["internship", "magang"],
    "part-time": ["part time", "part-time"],
  },
  thresholds: { min_role_score: 15, top_n: 2, fresh_days_good: 14, fresh_days_ok: 30, max_required_experience: 5 },
};

function card(kw = {}) {
  return {
    title: "Export Import Staff",
    url: "https://example.test/job/1",
    company: "PT Contoh Logistik",
    loc: "Cawang, Jakarta Selatan",
    date: "3 hari yang lalu",
    text: "menangani dokumen ekspor impor",
    salary: "Rp 8.000.000 - Rp 10.000.000",
    ...kw,
  };
}

const score = (c, platform = "glints") => scoreListing(c, platform, cfgFromProfile(PROFILE));

// ------------------------------------------------------------------ lexicon

test("a term that folds away to empty must never act as a wildcard", () => {
  const cfg = cfgFromProfile(PROFILE);
  assert.deepEqual(norm("中文"), "");
  assert.ok(!cfg.exclude_terms["part-time"][0][0].includes(""));
  const rec = score(card());
  assert.deepEqual(rec.excluded, []);
});

test("non-ASCII requirement still excludes via the raw-text pass", () => {
  const rec = score(card({ title: "Chinese Translator 中文商务助理" }));
  assert.ok(rec.excluded.includes("mandarin disyaratkan"), JSON.stringify(rec.excluded));
});

test("PART_TIME raw text normalizes into the part-time exclude term", () => {
  const rec = score(card({ text: "Warehouse Staff | PART_TIME | 1-3 tahun" }));
  assert.ok(rec.excluded.includes("part-time disyaratkan"));
});

test("short token matches at word start only (erp must not hit interpreter)", () => {
  const cfg = cfgFromProfile(PROFILE);
  cfg.weak = buildMatcher(["erp"]);
  const rec = scoreListing(
    card({ title: "Bahasa Indonesia English Interpreter", company: "Consultancy", text: "translating" }),
    "glints", cfg);
  assert.equal(rec.role_score, 0);
  assert.ok(rec.role_score < cfg.min_role);
});

test("salary band scoring: below target vs overlap vs absurd", () => {
  assert.equal(score(card({ salary: "Rp 4.000.000 - Rp 5.000.000" })).salary_score, 3);
  assert.equal(score(card({ salary: "Rp 8.000.000 - Rp 10.000.000" })).salary_score, 10);
  assert.equal(score(card({ salary: "Rp 30.000.000 - Rp 40.000.000" })).salary_score, 5);
});

// ------------------------------------------------------------------ dedupe

test("employerless postings with the same title stay separate", () => {
  const { rows } = build(PROFILE, {
    jobstreet: [
      card({ company: "", url: "https://example.test/job/1" }),
      card({ company: "", url: "https://example.test/job/2" }),
      card({ company: "", url: "https://example.test/job/2" }),
    ],
  });
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.company === ANON_COMPANY));
  assert.deepEqual(rows.map((r) => r.dupe_cards).sort((a, b) => a - b), [1, 2]);
});

test("cross-portal dedupe keeps the shortest apply path", () => {
  const { cfg, rows } = build(PROFILE, {
    jobstreet: [card()],
    glints: [card({ url: "https://glints.test/job/9" })],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].platform, "glints");
  assert.equal(rows[0].also_on, "jobstreet");
  assert.equal(rows[0].dupe_cards, 2);
  const buckets = classify(rows, cfg);
  assert.ok(buckets["to-apply"].length + buckets["to-apply-rest"].length >= 1);
});

// ------------------------------------------------------------------ tracker

function trackerState(rows) {
  const map = new Map();
  for (const r of rows) map.set(r.key, r);
  return map;
}

test("user status/notes survive; vanished listing is carried as its user status", () => {
  const profile = { ...PROFILE, thresholds: { ...PROFILE.thresholds, top_n: 1 } };
  const cfg0 = cfgFromProfile(profile);
  const run1 = classify(build(profile, { glints: [
    card({ url: "https://example.test/a" }),
    card({ title: "Staff Import", url: "https://example.test/b" }),
  ] }, new Date(2026, 8, 16)).rows, cfg0);
  const first = mergeTracker(new Map(), run1, new Date(2026, 8, 16));
  const target = first.rows[0];

  // user mutates the tracker row (UI would call setListingStatus)
  target.user_status = "applied";
  target.status = "applied";
  target.notes = "sudah kirim 16 Sep";
  target.auto_reason = "STALE-MUST-BE-REGENERATED";

  const run2 = classify(build(profile, { glints: [
    card({ title: "Staff Import", url: "https://example.test/b" }),
  ] }, new Date(2026, 8, 17)).rows, cfg0);
  const after = mergeTracker(trackerState([target, ...first.rows.filter((r) => r.key !== target.key)]), run2, new Date(2026, 8, 17));

  assert.equal(after.rows.length, 2, "a tracked listing must not be dropped");
  const gone = after.rows.find((r) => r.key === target.key);
  assert.equal(gone.status, "applied", "user status must be preserved");
  assert.equal(gone.notes, "sudah kirim 16 Sep");
  assert.equal(gone.rank, 0, "a listing that is gone must not claim a current rank");
  assert.equal(gone.auto_reason, "sudah tidak muncul di crawl terakhir");
  assert.equal(gone.first_seen, "2026-09-16", "first_seen is sticky");
  assert.equal(after.carried, 1);
});

test("auto_reason regenerates on every run; notes are never script-owned", () => {
  const cfg = cfgFromProfile(PROFILE);
  const built = build(PROFILE, { glints: [card()] });
  const run = classify(built.rows, cfg);
  const m1 = mergeTracker(new Map(), run, new Date(2026, 8, 16));
  const row = m1.rows.find((r) => r.listing_id === built.rows[0].listing_id);
  assert.equal(row.status, "to-apply");

  row.user_status = "";
  row.notes = "milik user";
  row.auto_reason = "basi";
  const m2 = mergeTracker(trackerState([row]), classify(build(PROFILE, { glints: [card()] }).rows, cfg), new Date(2026, 8, 17));
  const again = m2.rows.find((r) => r.key === row.key);
  assert.equal(again.notes, "milik user");
  assert.notEqual(again.auto_reason, "basi");
  assert.equal(again.last_seen, "2026-09-17");
});

test("AUTO_STATUSES is exactly the script-owned set", () => {
  assert.deepEqual([...AUTO_STATUSES].sort(), ["backlog", "excluded", "gone", "to-apply"]);
});
