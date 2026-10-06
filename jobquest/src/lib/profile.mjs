// jobquest/src/lib/profile.mjs — port of profile_lib.py's profile skeleton,
// query expansion, and validate() gate. Keeps the exact profile.json contract
// (version 1, source/candidate/role/geo/salary/level/industry_hints/
// exclude_terms/thresholds/queries) so files move between the app and the
// scripted pipeline unchanged.

import {
  DEFAULT_LEXICON, DEFAULT_THRESHOLDS, MARKET_QUERIES,
  PLATFORM_LOCATIONS, LINKEDIN_TIME_RANGES, TOOL_TERMS, ATS_TERMS,
} from "./lexicon.mjs";
import { norm } from "./core.mjs";

export function leaf(value = null, source = "user", evidence = null) {
  return { value, source, evidence };
}

export function dedupCi(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = norm(it).toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

export function isoNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const abs = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function mergeQueryKeywords(cvPhrases) {
  // proven market keywords first; a CV phrase joins only when it normalises
  // onto that proven vocabulary (an unproven phrase would generate crawl URLs
  // no previous sweep ever validated)
  const known = new Set(MARKET_QUERIES.map(norm));
  const out = [];
  const seen = new Set();
  for (const kw of [...MARKET_QUERIES, ...(cvPhrases || []).filter((c) => known.has(norm(c)))]) {
    const k = norm(kw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(kw);
  }
  return out;
}

export function defaultQueries(cvPhrases) {
  const keywords = mergeQueryKeywords(cvPhrases);
  const queries = {};
  for (const [platform, locations] of Object.entries(PLATFORM_LOCATIONS)) {
    const cfg = { keywords: [...keywords], locations: locations.map((l) => (typeof l === "object" ? { ...l } : l)) };
    if (platform === "linkedin") cfg.time_ranges = [...LINKEDIN_TIME_RANGES];
    if (platform === "dealls") cfg.location_filter_supported = false;
    queries[platform] = cfg;
  }
  return queries;
}

export function baseProfile({ cvSha256 = null, cvPagesValue = null, cvPhrases = null } = {}) {
  const band = DEFAULT_LEXICON.salary_band;
  return {
    version: 1,
    status: "draft",
    generated_at: isoNow(),
    source: {
      cv_path: null,
      cv_sha256: cvSha256,
      cv_pages: cvPagesValue,
      extractor: "deterministic-lexicon",
    },
    candidate: {
      name: leaf(), email: leaf(), phone: leaf(), linkedin: leaf(),
    },
    role: {
      titles: [],
      strong_keywords: [...DEFAULT_LEXICON.role_strong],
      weak_keywords: [...DEFAULT_LEXICON.role_weak],
      sales_exclusions: [...DEFAULT_LEXICON.salesish],
      seniority: { value: null, source: "derived", evidence: null },
      experience_years: { value: null, source: "derived", evidence: null },
      education: leaf(),
      languages: [],
      ats_terms: [],
      tool_terms: [],
      employers: [],
    },
    geo: { cities: [], suburbs: [], other_cities: [], exclude_patterns: [], source: "user" },
    salary: {
      min: null, max: null, max_reasonable: band.max_reasonable, currency: "IDR", source: "user",
    },
    level: {
      staff: [...DEFAULT_LEXICON.level_staff],
      supervisor: [...DEFAULT_LEXICON.level_sup],
      manager: [...DEFAULT_LEXICON.level_mgr],
    },
    industry_hints: [...DEFAULT_LEXICON.industry_hint],
    exclude_terms: Object.fromEntries(Object.entries(DEFAULT_LEXICON.exclude_terms).map(([k, v]) => [k, [...v]])),
    thresholds: { ...DEFAULT_THRESHOLDS },
    queries: defaultQueries(cvPhrases),
  };
}

/** profile["queries"][platform] expanded into the flat {kw, loc, tpr?, geo_id?}
 *  list the crawler feeds to its per-portal URL builder. (port of queries_for) */
export function queriesFor(profile, platform, maxQueries = null) {
  const cfgAll = profile.queries || {};
  if (!(platform in cfgAll)) {
    throw new Error(`platform ${platform} tidak ada di profile.queries; tersedia: ${Object.keys(cfgAll).sort()}`);
  }
  const cfg = cfgAll[platform] || {};
  const keywords = (cfg.keywords || []).filter(Boolean);
  const locations = cfg.locations || [];
  const timeRanges = cfg.time_ranges || [null];
  const out = [];
  for (const kw of keywords) {
    for (const loc of locations) {
      const name = typeof loc === "object" ? loc.name || "" : loc;
      const geoId = typeof loc === "object" ? loc.id : null;
      for (const tpr of timeRanges) {
        const rec = { kw, loc: name };
        if (tpr) rec.tpr = tpr;
        if (geoId) rec.geo_id = geoId;
        out.push(rec);
      }
    }
  }
  return maxQueries == null ? out : out.slice(0, maxQueries);
}

// ---------------------------------------------------------------- validation

export function isEmpty(v) {
  return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
}

export function userOwnedFields(profile) {
  const found = [];
  const walk = (node, path) => {
    if (node && typeof node === "object" && !Array.isArray(node) && node.source === "user") {
      if ("value" in node) {
        found.push([path, node.value]);
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        if (k === "source" || k === "evidence") continue;
        found.push([(path ? path + "." : "") + k, v]);
      }
      return;
    }
    if (node && typeof node === "object") {
      if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`));
      else for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(profile, "");
  return found;
}

export function confirmationChecklist(profile) {
  return userOwnedFields(profile).map(
    ([p, v]) => ({ path: p, empty: isEmpty(v), shown: isEmpty(v) ? "(kosong)" : JSON.stringify(v) }),
  );
}

export function validate(profile) {
  // port of profile_lib.validate: human-readable problems; [] == valid.
  const problems = [];
  if (!profile || typeof profile !== "object") return ["profile bukan object JSON"];

  if (profile.version !== 1) problems.push(`version harus 1, ditemukan ${JSON.stringify(profile.version)}`);
  if (!["draft", "confirmed"].includes(profile.status)) {
    problems.push(`status harus 'draft' atau 'confirmed', ditemukan ${JSON.stringify(profile.status)}`);
  }

  const src = profile.source || {};
  for (const f of ["cv_path", "cv_sha256", "extractor"]) {
    if (!src[f]) problems.push(`source.${f} kosong`);
  }
  if (!Number.isInteger(src.cv_pages) || src.cv_pages < 1) {
    problems.push(`source.cv_pages harus integer >= 1, ditemukan ${JSON.stringify(src.cv_pages)}`);
  }

  const candidate = profile.candidate || {};
  for (const f of ["name", "email", "phone", "linkedin"]) {
    const node = candidate[f];
    if (!node || isEmpty(node.value)) problems.push(`candidate.${f} kosong (tidak bisa dibaca dari CV)`);
    else if (node.source === "cv" && !node.evidence) problems.push(`candidate.${f} bersumber 'cv' tanpa evidence`);
  }

  const role = profile.role || {};
  if (!role.titles || !role.titles.length) problems.push("role.titles kosong (tidak ada judul posisi terbaca dari CV)");
  for (const [i, node] of (role.titles || []).entries()) {
    if (!node || isEmpty(node.value)) problems.push(`role.titles[${i}] tidak punya value`);
    else if (!node.evidence) problems.push(`role.titles[${i}] tanpa evidence`);
  }
  for (const key of ["employers", "ats_terms", "tool_terms"]) {
    for (const [i, node] of (role[key] || []).entries()) {
      if (!node || isEmpty(node.value) || !node.evidence) problems.push(`role.${key}[${i}] tidak punya value/evidence`);
    }
  }
  const scoring = new Set([...(role.strong_keywords || []), ...(role.weak_keywords || [])].map(norm));
  const leaked = Object.keys(TOOL_TERMS).filter((t) => scoring.has(norm(t)));
  if (leaked.length) {
    problems.push("alat/sistem dipromosikan ke role matching (harus di role.tool_terms saja): " + leaked.join(", "));
  }
  if (!role.strong_keywords || !role.strong_keywords.length) problems.push("role.strong_keywords kosong");
  if (!role.weak_keywords || !role.weak_keywords.length) problems.push("role.weak_keywords kosong");
  if (isEmpty((role.seniority || {}).value)) problems.push("role.seniority.value kosong");
  const exp = role.experience_years || {};
  if (!Number.isInteger(exp.value) || exp.value < 0) {
    problems.push(`role.experience_years.value harus integer >= 0, ditemukan ${JSON.stringify(exp.value)}`);
  } else if (!exp.evidence) {
    problems.push("role.experience_years tanpa evidence (aritmetika tanggal wajib dicatat)");
  }

  const levels = profile.level || {};
  for (const bucket of ["staff", "supervisor", "manager"]) {
    if (!levels[bucket] || !levels[bucket].length) problems.push(`level.${bucket} kosong`);
  }
  if (!profile.industry_hints || !profile.industry_hints.length) problems.push("industry_hints kosong");
  if (!profile.exclude_terms || !Object.keys(profile.exclude_terms).length) problems.push("exclude_terms kosong");

  const thr = profile.thresholds || {};
  for (const key of ["min_role_score", "top_n", "fresh_days_good", "fresh_days_ok", "max_required_experience"]) {
    if (!Number.isInteger(thr[key])) problems.push(`thresholds.${key} harus integer, ditemukan ${JSON.stringify(thr[key])}`);
  }
  if (Number.isInteger(thr.fresh_days_good) && Number.isInteger(thr.fresh_days_ok) && thr.fresh_days_good > thr.fresh_days_ok) {
    problems.push("thresholds tidak konsisten: fresh_days_good > fresh_days_ok");
  }

  const queries = profile.queries || {};
  for (const platform of Object.keys(PLATFORM_LOCATIONS)) {
    const cfg = queries[platform];
    if (!cfg || typeof cfg !== "object") { problems.push(`queries.${platform} tidak ada`); continue; }
    if (!cfg.keywords || !cfg.keywords.length) problems.push(`queries.${platform}.keywords kosong`);
    if (!cfg.locations || !cfg.locations.length) problems.push(`queries.${platform}.locations kosong`);
    if (platform === "linkedin" && !cfg.time_ranges) problems.push("queries.linkedin.time_ranges kosong");
    if (platform === "dealls" && cfg.location_filter_supported !== false) {
      problems.push("queries.dealls.location_filter_supported harus false (URL Dealls tidak menerima lokasi)");
    }
    for (const loc of cfg.locations || []) {
      if (typeof loc === "object" && !loc.id) problems.push(`queries.${platform}.locations punya entry tanpa id: ${JSON.stringify(loc)}`);
    }
  }

  const salary = profile.salary || {};
  for (const [path, value] of userOwnedFields(profile)) {
    if (isEmpty(value)) problems.push(`user field kosong: ${path} (needs-user-input)`);
  }
  const smin = salary.min, smax = salary.max;
  if (Number.isInteger(smin) && Number.isInteger(smax)) {
    if (smax < smin) problems.push(`geo/salary tidak konsisten: salary.max (${smax}) < salary.min (${smin})`);
    const cap = salary.max_reasonable;
    if (Number.isInteger(cap) && smax > cap) problems.push(`salary tidak konsisten: salary.max (${smax}) > salary.max_reasonable (${cap})`);
    if (smin < 0 || smax < 0) problems.push("salary tidak boleh negatif");
  }
  if (salary.currency !== "IDR") problems.push(`salary.currency harus IDR, ditemukan ${JSON.stringify(salary.currency)}`);

  return problems;
}

export { ATS_TERMS, TOOL_TERMS };
