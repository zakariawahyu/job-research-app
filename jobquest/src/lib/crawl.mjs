// jobquest/src/lib/crawl.mjs — serverless crawlers. Ported URL grammars and
// card mapping from job-apply/scripts/adapters/*.js; the DOM/CDP layer of the
// browser pipeline is replaced by plain fetch + payload parsing, because all
// four of these portals answer an ordinary HTTPS GET from a datacenter IP
// (verified 2026-09-16):
//   glints   -> explore page HTML, jobs in __NEXT_DATA__ props.pageProps.initialJobs.jobsInPage
//   dealls   -> public JSON API api.sejutacita.id/v1/explore-job/job
//   kalibrr  -> /home/te/<kw-slug> HTML, jobs in __NEXT_DATA__ props.pageProps.jobs
//   linkedin -> jobs-guest API (seeMoreJobPostings) returning <li> card fragments
//   jobstreet-> Akamai 403 from servers; NOT hosted-crawled. It is fed by the
//               local browser pipeline through POST /api/crawl/import.

import { queriesFor } from "./profile.mjs";
import { CRAWLABLE_PLATFORMS } from "./lexicon.mjs";
import { canonUrl } from "./core.mjs";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 15000;
export const QUERIES_PER_PLATFORM_PER_CRAWL = 12;
export const MAX_PAGES_PER_QUERY = 3; // dealls pages past the first

async function get(url, opts = {}) {
  const res = await fetch(url, {
    headers: {
      "user-agent": UA,
      "accept-language": "id-ID,id;q=0.9,en;q=0.8",
      accept: opts.json ? "application/json" : "text/html,application/xhtml+xml,*/*;q=0.8",
      ...opts.headers,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "follow",
  });
  return res;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function stripHtml(html) {
  return String(html == null ? "" : html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|li|ul|ol|div|h[1-6]|tr|td|table|section)>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"').replace(/&mdash;|&ndash;/gi, "-")
    .replace(/&hellip;/gi, "...")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&#x2F;/g, "/")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'");
}

// ------------------------------------------------------------------ glints

function glintsPlus(s) {
  return encodeURIComponent(String(s == null ? "" : s).trim()).replace(/%20/g, "+");
}

function glintsSlug(s) {
  return String(s == null ? "" : s)
    .toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function glintsText(v) {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  return String(v.formattedName || v.name || "").trim();
}

function glintsNum(v) { return typeof v === "number" && isFinite(v) ? v : null; }

function glintsCard(job, now) {
  if (!job || typeof job !== "object") return null;
  const title = String(job.title == null ? "" : job.title).trim();
  const id = String(job.id == null ? "" : job.id).trim();
  if (!title || !id) return null;
  const url = "https://glints.com/id/opportunities/jobs/" + (glintsSlug(title) || "job") + "/" + id;

  const co = job.company && typeof job.company === "object" ? job.company : null;
  const company = co ? String(co.name || co.brandName || "").trim() : "";
  const industry = co && co.industry ? String(co.industry.name || "").trim() : "";
  const category = job.hierarchicalJobCategory ? String(job.hierarchicalJobCategory.name || "").trim() : "";
  const skills = (Array.isArray(job.skills) ? job.skills : [])
    .map((s) => (s && s.skill && s.skill.name) || (typeof s === "string" ? s : ""))
    .filter(Boolean).map((s) => String(s).trim());

  const salaries = Array.isArray(job.salaries) ? job.salaries.filter((s) => s && typeof s === "object") : [];
  const showSalary = job.shouldShowSalary !== false;
  const mins = showSalary ? salaries.map((s) => glintsNum(s.minAmount)).filter((n) => n) : [];
  const maxs = showSalary ? salaries.map((s) => glintsNum(s.maxAmount)).filter((n) => n) : [];
  const salaryMin = mins.length ? Math.min(...mins) : null;
  const salaryMax = maxs.length ? Math.max(...maxs) : null;
  const glintsRupiah = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");
  let salary = "";
  if (salaryMin && salaryMax && salaryMin !== salaryMax) salary = glintsRupiah(salaryMin) + " \u2013 " + glintsRupiah(salaryMax);
  else if (salaryMax || salaryMin) salary = glintsRupiah(salaryMax || salaryMin);

  const postedAt = String(job.createdAt || job.updatedAt || "").trim();
  const created = Date.parse(postedAt);
  const ageDays = isNaN(created) ? null : Math.max(0, Math.floor((now - created) / 86400000));
  const date = ageDays === null ? "" : ageDays === 0 ? "Hari ini" : ageDays + " hari yang lalu";

  const place = job.location && typeof job.location === "object" ? job.location : {};
  const parents = Array.isArray(place.parents) ? place.parents.filter(Boolean) : [];
  const district = glintsText(job.citySubDivision) || glintsText(place);
  const city = glintsText(job.city) ||
    glintsText(parents.find((p) => p.administrativeLevelName === "City") || parents[0]);
  const locParts = [];
  if (district) locParts.push(district);
  if (city && city !== district) locParts.push(city);
  if (!locParts.length) { const c = glintsText(job.country); if (c) locParts.push(c); }

  const expMin = glintsNum(job.minYearsOfExperience);
  const expMax = glintsNum(job.maxYearsOfExperience);
  const jobType = String(job.type || "").trim();
  const expText = expMin === null && expMax === null ? ""
    : (expMin === null ? "" : expMin) + "\u2013" + (expMax === null ? "" : expMax) + " tahun";
  const loc = locParts.join(", ");
  const text = [title, company, loc, salary, jobType, expText, skills.join(", ")].filter(Boolean).join(" | ");

  return {
    title, url, id, company, loc, salary,
    salary_min: salaryMin, salary_max: salaryMax,
    date, posted_at: postedAt, posted_age_days: ageDays,
    text, skills, category, industry,
    education: String(job.educationLevel || "").trim(),
    exp_min: expMin, exp_max: expMax,
    job_type: jobType,
    work_arrangement: String(job.workArrangementOption || "").trim(),
    source: String(job.source || "").trim(),
  };
}

async function crawlGlints(q, now, budget) {
  const parts = ["keyword=" + glintsPlus(q.kw), "country=ID"];
  if (q.loc) parts.push("locationName=" + glintsPlus(q.loc));
  if (q.geo_id) parts.push("filterLocationIds=" + q.geo_id);
  const url = "https://glints.com/id/opportunities/jobs/explore?" + parts.join("&");
  budget.used += 1;
  const res = await get(url);
  if (!res.ok) throw new Error(`glints HTTP ${res.status}`);
  const html = await res.text();
  const m = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html);
  if (!m) return [];
  let jobs = [];
  try {
    jobs = JSON.parse(m[1]).props.pageProps.initialJobs.jobsInPage || [];
  } catch { return []; }
  return jobs.map((j) => glintsCard(j, now)).filter(Boolean);
}

// ------------------------------------------------------------------ dealls

const DEALLS_API = "https://api.sejutacita.id/v1/explore-job/job";
const DEALLS_JOB_API = "https://api.sejutacita.id/v1/job-portal/job/";
const EMPLOYMENT_LABELS = { fullTime: "Penuh waktu", contract: "Kontrak", partTime: "Paruh waktu", internship: "Magang", freelance: "Freelance" };
const WORKPLACE_LABELS = { onSite: "On-site", remote: "Remote", hybrid: "Hybrid" };

async function crawlDealls(q, now, budget) {
  // Dealls' explore grammar takes no location param (adapter note); vary keyword only.
  const cards = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = new URLSearchParams({
      page: String(page), limit: "50", search: q.kw,
      sortParam: "mostRelevant", sortBy: "asc", boostTheBoostedJob: "true",
      published: "true", status: "active",
    });
    budget.used += 1;
    const res = await get(`${DEALLS_API}?${params}`, { json: true });
    if (!res.ok) throw new Error(`dealls HTTP ${res.status}`);
    const body = await res.json();
    const data = body?.data || {};
    const docs = Array.isArray(data.docs) ? data.docs : [];
    for (const doc of docs) {
      const title = String(doc.role || "").trim();
      const slug = String(doc.slug || "").trim();
      const companySlug = doc.company?.slug ? String(doc.company.slug) : "";
      const url = slug ? `https://dealls.com/loker/${slug}${companySlug ? "~" + companySlug : ""}` : "";
      if (!title || !url) continue;
      const emp = Array.isArray(doc.employmentTypes) ? String(doc.employmentTypes[0] || "") : "";
      const wp = String(doc.workplaceType || "");
      const sr = (doc.salaryRange && Number.isFinite(Number(doc.salaryRange.start)) && Number.isFinite(Number(doc.salaryRange.end))) ? doc.salaryRange : null;
      const idr = (n) => "Rp" + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      const posted = doc.publishedAt ? Date.parse(doc.publishedAt) : NaN;
      const ageDays = Number.isFinite(posted) ? Math.max(0, Math.floor((now - posted) / 86400000)) : null;
      cards.push({
        title,
        company: doc.company?.name ? String(doc.company.name) : "",
        url,
        loc: doc.city?.name ? String(doc.city.name) : "",
        salary: sr ? idr(sr.start) + " \u2013 " + idr(sr.end).slice(2) : "",
        salary_min: sr ? Number(sr.start) : null,
        salary_max: sr ? Number(sr.end) : null,
        date: ageDays === null ? "" : ageDays + " days ago",
        postedAt: doc.publishedAt || "",
        postedAgeDays: ageDays,
        employmentType: EMPLOYMENT_LABELS[emp] || emp,
        workplaceType: WORKPLACE_LABELS[wp] || wp,
        skills: Array.isArray(doc.skills) ? doc.skills.map((s) => String(s?.name || "")).filter(Boolean) : [],
        id: String(doc.id || ""),
        source: "dealls",
      });
    }
    totalPages = Number(data.totalPages) || 1;
    page += 1;
    if (page <= totalPages && page <= MAX_PAGES_PER_QUERY && budget.used < budget.max) await sleep(250);
  } while (page <= totalPages && page <= MAX_PAGES_PER_QUERY && budget.used < budget.max);

  // description detail is a second call per card (best-effort, bounded).
  // Capped per query so one query's 50 cards can't starve the fetch budget
  // of the other queries in the same crawl pass.
  const DETAIL_CAP = 15;
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= Math.min(cards.length, DETAIL_CAP) || budget.used >= budget.max) return;
      const card = cards[i];
      if (!card.id) continue;
      budget.used += 1;
      try {
        const dr = await get(DEALLS_JOB_API + encodeURIComponent(card.id), { json: true });
        if (!dr.ok) continue;
        const dj = await dr.json();
        const r = dj?.data?.result;
        if (!r) continue;
        const dt = (stripHtml(r.requirements) + " \n" + stripHtml(r.responsibilities)).slice(0, 2500);
        if (dt.trim()) {
          card.detailedText = dt;
          const flat = dt.replace(/\s+/g, " ").trim();
          const prefix = `${card.employmentType} \u00b7 ${card.workplaceType} \u00b7 ${card.loc} \u00b7 ${card.salary || "Tidak Ditampilkan"} `;
          const skillsTail = card.skills.length ? " | Skills: " + card.skills.join(", ") : "";
          card.text = (prefix + "| " + flat.slice(0, 220) + skillsTail).slice(0, 400);
        }
      } catch { /* detail is best-effort; card keeps title/url */ }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
  return cards;
}

// ------------------------------------------------------------------ kalibrr

function kalibrrSlugify(s) {
  return String(s == null ? "" : s).toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function kalibrrMoney(n) {
  return "Rp\u00a0" + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function kalibrrIntervalSuffix(iv) {
  if (!iv) return "";
  const s = String(iv).toLowerCase();
  if (s.startsWith("month")) return " / bulan";
  if (s.startsWith("year")) return " / tahun";
  if (s.startsWith("day")) return " / hari";
  if (s.startsWith("hour")) return " / jam";
  return " / " + iv;
}

function kalibrrRelTime(iso, now) {
  const t = Date.parse(iso);
  if (isNaN(t)) return "";
  const m = Math.round((now - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + (m === 1 ? " minute ago" : " minutes ago");
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
  const d = Math.round(h / 24);
  return d + (d === 1 ? " day ago" : " days ago");
}

function kalibrrMapJob(j, now) {
  if (!j || !j.name || !j.id) return null;
  const ccode = (j.company && j.company.code) || (j.companyInfo && j.companyInfo.code) || "";
  const slug = j.slug || kalibrrSlugify(j.name);
  if (!ccode || !slug || !String(j.name).trim()) return null;
  const addr = (j.googleLocation && j.googleLocation.addressComponents) || {};
  const loc = [addr.city, addr.country].filter(Boolean).join(", ");
  const min = typeof j.baseSalary === "number" && j.baseSalary > 0 ? j.baseSalary : null;
  const max = typeof j.maximumSalary === "number" && j.maximumSalary > 0 ? j.maximumSalary : null;
  let salary, salaryMin = null, salaryMax = null;
  if (j.salaryShown === false || (min === null && max === null)) {
    salary = "Gaji Tidak Diumumkan";
  } else {
    const sfx = kalibrrIntervalSuffix(j.salaryInterval);
    if (min !== null && max !== null) salary = kalibrrMoney(min) + " - " + kalibrrMoney(max) + sfx;
    else if (min !== null) salary = "Dari " + kalibrrMoney(min) + sfx;
    else salary = "Hingga " + kalibrrMoney(max) + sfx;
    salaryMin = min; salaryMax = max;
  }
  const dateParts = [];
  if (j.esRecruiterLastSeen) {
    const rel = kalibrrRelTime(j.esRecruiterLastSeen, now);
    if (rel) dateParts.push("Rekruter terakhir aktif " + rel);
  } else if (j.activationDate) {
    const rel = kalibrrRelTime(j.activationDate, now);
    if (rel) dateParts.push("Posted " + rel);
  }
  if (j.applicationEndDate) {
    const d = new Date(Date.parse(j.applicationEndDate));
    if (!isNaN(d.getTime())) {
      const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      dateParts.push("Apply before " + d.getUTCDate() + " " + MON[d.getUTCMonth()]);
    }
  }
  const text = [stripHtml(j.description), stripHtml(j.qualifications)].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const skills = [];
  for (const s of Array.isArray(j.jobSdsSkills) ? j.jobSdsSkills : []) {
    const nm = s && s.sdsSkill && s.sdsSkill.name;
    if (nm && !skills.includes(nm)) skills.push(nm);
  }
  const card = {
    title: String(j.name).trim(),
    url: "https://www.kalibrr.com/c/" + ccode + "/jobs/" + j.id + "/" + slug,
    company: (j.company && j.company.name) || j.companyName || "",
    loc, salary,
    date: dateParts.join(" | "),
    text, id: j.id,
    job_type: j.tenure || "",
    work_arrangement: j.isWorkFromHome ? "Remote" : j.isHybrid ? "Hybrid" : "On-site",
    industry: (j.companyInfo && j.companyInfo.industry) || (j.company && j.company.industry) || "",
    category: j.function || "",
    source: "kalibrr",
  };
  if (salaryMin !== null && salaryMax !== null) { card.salary_min = Math.round(Math.min(salaryMin, salaryMax)); card.salary_max = Math.round(Math.max(salaryMin, salaryMax)); }
  else if (salaryMin !== null) card.salary_min = Math.round(salaryMin);
  else if (salaryMax !== null) card.salary_max = Math.round(salaryMax);
  const at = Date.parse(j.activationDate || j.createdAt);
  if (!isNaN(at)) card.posted_age_days = Math.max(0, Math.floor((now - at) / 86400000));
  if (skills.length) card.skills = skills;
  return card;
}

async function crawlKalibrr(q, now, budget) {
  const kw = kalibrrSlugify(q.kw);
  if (!kw) return [];
  const tail = /jakarta/i.test(String(q.loc || "")) ? kw + "-jakarta" : kw;
  budget.used += 1;
  const res = await get("https://www.kalibrr.com/home/te/" + tail);
  if (!res.ok) throw new Error(`kalibrr HTTP ${res.status}`);
  const html = await res.text();
  const m = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html);
  if (!m) return [];
  let jobs = [];
  try {
    jobs = JSON.parse(m[1]).props.pageProps.jobs || [];
  } catch { return []; }
  return jobs.map((j) => kalibrrMapJob(j, now)).filter(Boolean);
}

// ------------------------------------------------------------------ linkedin

const LI_GEO_NAMES = {
  "Jakarta Selatan": "Jakarta Selatan",
  "Jakarta Timur": "Jakarta Timur",
  "Jakarta": "Jakarta",
};

async function crawlLinkedin(q, now, budget) {
  const params = new URLSearchParams({
    keywords: q.kw || "",
    location: `${LI_GEO_NAMES[q.loc] || q.loc || "Indonesia"}, Indonesia`,
  });
  if (q.tpr) params.set("f_TPR", q.tpr);
  const url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?" + params.toString();
  budget.used += 1;
  const res = await get(url);
  if (!res.ok) throw new Error(`linkedin HTTP ${res.status}`);
  const html = await res.text();
  const cards = [];
  for (const chunk of html.split(/<li>/).slice(1)) {
    const href = /base-card__full-link[^>]*href="([^"]+)"/.exec(chunk);
    const titleM = /base-search-card__title[^>]*>\s*([\s\S]*?)\s*<\/h3>/.exec(chunk);
    if (!href || !titleM) continue;
    const urlRaw = decodeEntities(href[1]).split("?")[0];
    if (!/\/jobs\/view\//.test(urlRaw)) continue;
    const title = stripHtml(titleM[1]);
    if (!title) continue;
    const compM = /base-search-card__subtitle[\s\S]*?<\/h4>/.exec(chunk);
    const company = compM ? stripHtml(compM[0]) : "";
    const locM = /job-search-card__location[^>]*>\s*([\s\S]*?)\s*<\/span>/.exec(chunk);
    const loc = locM ? stripHtml(locM[1]) : "";
    const timeM = /<time[^>]*datetime="([^"]+)"/.exec(chunk);
    const idM = /-(\d{5,})$/.exec(urlRaw.replace(/\/$/, ""));
    let ageDays = null;
    if (timeM) {
      const t = Date.parse(timeM[1]);
      if (!isNaN(t)) ageDays = Math.max(0, Math.floor((now - t) / 86400000));
    }
    cards.push({
      title, company, loc,
      salary: "",
      date: timeM ? timeM[1] : "",
      datetime: timeM ? timeM[1].slice(0, 10) : "",
      posted_age_days: ageDays,
      url: urlRaw,
      text: `${title} ${company} ${loc}`.trim(),
      id: idM ? idM[1] : undefined,
      source: "linkedin",
    });
  }
  return cards;
}

// ------------------------------------------------------------------ driver

const CRAWLERS = {
  glints: crawlGlints,
  dealls: crawlDealls,
  kalibrr: crawlKalibrr,
  linkedin: crawlLinkedin,
};

export function hostedPlatforms() {
  return [...CRAWLABLE_PLATFORMS];
}

/**
 * Crawl one platform for a profile with query rotation:
 * queries = queriesFor(profile, platform); the slice starting at `offset`
 * (mod length) of `limit` queries is fetched, so repeated crawls walk the
 * whole query set instead of hammering the same first page.
 * `fresh` (first-ever crawl) starts at query 0, which keeps seeding deterministic.
 */
export async function crawlPlatform(platform, profile, { offset = 0, limit = QUERIES_PER_PLATFORM_PER_CRAWL, maxFetches = 45, fresh = false } = {}) {
  const crawl = CRAWLERS[platform];
  if (!crawl) throw new Error(`platform ${platform} tidak di-crawl server (jobstreet pakai import lokal)`);
  const all = queriesFor(profile, platform);
  if (!all.length) return { cards: [], queries: 0, total: 0, errors: [] };
  const start = fresh ? 0 : ((offset % all.length) + all.length) % all.length;
  const chosen = [];
  for (let i = 0; i < Math.min(limit, all.length); i++) chosen.push(all[(start + i) % all.length]);

  const now = Date.now();
  const budget = { used: 0, max: maxFetches };
  const seen = new Set();
  const cards = [];
  const errors = [];
  let consecutiveBlocked = 0;
  for (const q of chosen) {
    if (budget.used >= budget.max) { errors.push("budget fetch tercapai"); break; }
    try {
      const got = await crawl(q, now, budget);
      consecutiveBlocked = 0;
      for (const c of got) {
        const k = c.id ? `${platform}:${c.id}` : `${platform}:${canonUrl(c.url)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        cards.push(c);
      }
    } catch (e) {
      errors.push(`${q.kw}@${q.loc || "-"}: ${e.message}`);
      // WAF block (403/429) is sticky: give the portal backoff after 3 in a row
      consecutiveBlocked = /HTTP 403|HTTP 429/.test(e.message) ? consecutiveBlocked + 1 : 0;
      if (consecutiveBlocked >= 3) { errors.push(`${platform}: diblokir (rate-limit?), lanjut portal lain`); break; }
    }
    await sleep(300);
  }
  return { cards, queries: chosen.length, total: all.length, errors };
}
