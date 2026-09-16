// job-apply/scripts/adapters/dealls.js
//
// Dealls (dealls.com) adapter for the shared sweep driver (scripts/sweep.js).
// Standalone: no imports, no DOM scraping of the listing cards.
//
// SOURCE OF TRUTH (verified against the live site):
//   dealls.com is a Next.js app whose /loker listing renders client-side, but the
//   page itself hydrates from a public JSON API on a different host:
//
//     https://api.sejutacita.id/v1/explore-job/job?page=1&limit=18&search=<kw>
//         &sortParam=mostRelevant&sortBy=asc&boostTheBoostedJob=true
//         &published=true&status=active
//
//   Returned shape: { code, data: { docs: Job[], totalDocs, totalPages, page } }.
//   The listing page's own XHR is observed with:
//     performance.getEntriesByType("resource") -> url includes "/explore-job/job"
//
//   `search=<kw>` is used for keyword queries; the category form
//   (/loker?loker=<slug>) maps to `categorySlug=<slug>` — confirmed by the
//   resource entry the page emits for that URL.
//
//   Each listing doc carries no description body, so per-card description is a
//   second call to https://api.sejutacita.id/v1/job-portal/job/<id>
//   (data.result.requirements / .responsibilities, HTML strings).
//
// LOCATION: dealls' URL grammar has no location parameter (the legacy sweep
//   issued one URL per (kw, loc) pair, so 116 pages collapsed onto 29 unique
//   URLs and 91 pages returned zero cards). buildUrl therefore ignores q.loc
//   entirely for search queries; callers must vary the keyword instead.
//
// Cards are built in the page realm: the API is a different origin, so the
// fetches run through page.evaluate (dealls.com origin, exactly like the app's
// own requests). All output is real API data; nothing is synthesised.

const DEALLS_API = "https://api.sejutacita.id/v1/explore-job/job";
const DEALLS_JOB_API = "https://api.sejutacita.id/v1/job-portal/job/";
const DEALLS_PAGE_LIMIT = 50;
const DETAIL_CONCURRENCY = 6;

const EMPLOYMENT_LABELS = {
  fullTime: "Penuh waktu",
  contract: "Kontrak",
  partTime: "Paruh waktu",
  internship: "Magang",
  freelance: "Freelance",
};
const WORKPLACE_LABELS = {
  onSite: "On-site",
  remote: "Remote",
  hybrid: "Hybrid",
};

// Per-query cursor. buildUrl() runs exactly once per query (driver contract), so
// it is the reset point; extractInPage()/loadMore() advance the API page cursor.
const deallsState = {
  spec: null,
  cursor: 0,
  total: null,
  totalPages: null,
  cache: {},
};

function deallsSpec(q) {
  const query = q || {};
  const spec = {
    page: 1,
    limit: DEALLS_PAGE_LIMIT,
    sortParam: "mostRelevant",
    sortBy: "asc",
    boostTheBoostedJob: "true",
    published: "true",
    status: "active",
  };
  if (query.loker) spec.categorySlug = String(query.loker);
  else spec.search = String(query.kw || "");
  return spec;
}

globalThis.__adapter = {
  platform: "dealls",

  buildUrl(q) {
    const query = q || {};
    deallsState.spec = deallsSpec(query);
    deallsState.cursor = 0;
    deallsState.total = null;
    deallsState.totalPages = null;
    deallsState.cache = {};
    // q.loc is deliberately unused: dealls' listing URL has no location filter.
    if (query.loker) return "https://dealls.com/loker?loker=" + encodeURIComponent(query.loker);
    return "https://dealls.com/loker?search=" + encodeURIComponent(String(query.kw || ""));
  },

  // Bounded readiness wait: the listing page is hydrated once its own search XHR
  // has completed (or once job anchors exist). Extraction itself only needs the
  // hydrated realm, so this never runs away — 8s cap, 300ms poll.
  async waitReady(page) {
    const deadline = Date.now() + 8000;
    for (;;) {
      let ready = false;
      try {
        ready = await page.evaluate(
          "(() => {" +
            '  const hits = performance.getEntriesByType("resource")' +
            '    .some(r => r.name.indexOf("/explore-job/job?") !== -1);' +
            '  if (hits) return true;' +
            '  return !!document.querySelector(\'a[href*="/loker/"]\');' +
            "})()"
        );
      } catch (e) {
        ready = false;
      }
      if (ready || Date.now() >= deadline) return;
      await new Promise((r) => setTimeout(r, 300));
    }
  },

  // Fetches one API page worth of jobs (plus their description details) and
  // returns normalized cards. Cached per cursor so the driver's
  // extract -> loadMore -> extract loop never refetches the same page.
  async extractInPage(page) {
    const spec = deallsState.spec || deallsSpec({});
    if (deallsState.cache[deallsState.cursor]) return deallsState.cache[deallsState.cursor];

    const args = JSON.stringify({
      api: DEALLS_API,
      jobApi: DEALLS_JOB_API,
      spec: Object.assign({}, spec, { page: deallsState.cursor + 1 }),
      concurrency: DETAIL_CONCURRENCY,
      employmentLabels: EMPLOYMENT_LABELS,
      workplaceLabels: WORKPLACE_LABELS,
    });

    const payload = await page.evaluate(
      "(async () => {\n" +
        "  const A = " + args + ";\n" +
        "  const qs = Object.keys(A.spec).map(k => k + '=' + encodeURIComponent(A.spec[k])).join('&');\n" +
        "  const resp = await fetch(A.api + '?' + qs);\n" +
        "  if (!resp.ok) throw new Error('explore-job HTTP ' + resp.status);\n" +
        "  const body = await resp.json();\n" +
        "  const data = (body && body.data) ? body.data : {};\n" +
        "  const docs = Array.isArray(data.docs) ? data.docs : [];\n" +
        "  const stripHtml = h => String(h === null || h === undefined ? '' : h)\n" +
        "    .replace(/<[^>]*>/g, ' ')\n" +
        "    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, \"'\")\n" +
        "    .replace(/&quot;/g, '\"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')\n" +
        "    .replace(/\\s+/g, ' ').trim();\n" +
        "  const idr = n => {\n" +
        "    const s = String(Math.round(Number(n)));\n" +
        "    let out = '';\n" +
        "    for (let i = 0; i < s.length; i++) { out += s[i]; const rem = s.length - 1 - i; if (rem > 0 && rem % 3 === 0) out += '.'; }\n" +
        "    return 'Rp' + out;\n" +
        "  };\n" +
        "  const now = Date.now();\n" +
        "  const cards = [];\n" +
        "  for (const doc of docs) {\n" +
        "    const title = String(doc.role || '').trim();\n" +
        "    const slug = String(doc.slug || '').trim();\n" +
        "    const companySlug = doc.company && doc.company.slug ? String(doc.company.slug) : '';\n" +
        "    const url = slug ? ('https://dealls.com/loker/' + slug + (companySlug ? '~' + companySlug : '')) : '';\n" +
        "    if (!title || !url) continue;\n" +
        "    const emp = Array.isArray(doc.employmentTypes) ? String(doc.employmentTypes[0] || '') : '';\n" +
        "    const wp = String(doc.workplaceType || '');\n" +
        "    const sr = (doc.salaryRange && Number.isFinite(Number(doc.salaryRange.start)) && Number.isFinite(Number(doc.salaryRange.end))) ? doc.salaryRange : null;\n" +
        "    const posted = doc.publishedAt ? Date.parse(doc.publishedAt) : NaN;\n" +
        "    const ageDays = Number.isFinite(posted) ? Math.max(0, Math.floor((now - posted) / 86400000)) : null;\n" +
        "    cards.push({\n" +
        "      title,\n" +
        "      company: (doc.company && doc.company.name) ? String(doc.company.name) : '',\n" +
        "      url,\n" +
        "      loc: (doc.city && doc.city.name) ? String(doc.city.name) : '',\n" +
        "      salary: sr ? (idr(sr.start) + ' – ' + idr(sr.end).slice(2)) : '',\n" +
        "      salaryRange: sr,\n" +
        "      date: ageDays === null ? '' : ageDays + ' days ago',\n" +
        "      postedAt: doc.publishedAt || '',\n" +
        "      postedAgeDays: ageDays,\n" +
        "      employmentType: A.employmentLabels[emp] || emp,\n" +
        "      workplaceType: A.workplaceLabels[wp] || wp,\n" +
        "      skills: Array.isArray(doc.skills) ? doc.skills.map(s => String((s && s.name) || '')).filter(Boolean) : [],\n" +
        "      id: String(doc.id || ''),\n" +
        "      closed: String(doc.status || 'active') !== 'active',\n" +
        "      externalPlatformApplyUrl: doc.externalPlatformApplyUrl || null,\n" +
        "      lastActivelyHiringAt: doc.lastActivelyHiringAt || null,\n" +
        "    });\n" +
        "  }\n" +
        "  let next = 0;\n" +
        "  const worker = async () => {\n" +
        "    for (;;) {\n" +
        "      const i = next++;\n" +
        "      if (i >= cards.length) return;\n" +
        "      const card = cards[i];\n" +
        "      if (!card.id) continue;\n" +
        "      try {\n" +
        "        const dr = await fetch(A.jobApi + encodeURIComponent(card.id));\n" +
        "        if (!dr.ok) continue;\n" +
        "        const dj = await dr.json();\n" +
        "        const res = (dj && dj.data && dj.data.result) ? dj.data.result : null;\n" +
        "        if (!res) continue;\n" +
        "        const dt = (stripHtml(res.requirements) + ' \\n' + stripHtml(res.responsibilities)).slice(0, 2500);\n" +
        "        if (dt.trim()) {\n" +
        "          card.detailedText = dt;\n" +
        "          const flat = dt.replace(/\\s+/g, ' ').trim();\n" +
        "          const prefix = card.employmentType + ' · ' + card.workplaceType + ' · ' + card.loc + ' · ' + (card.salary || 'Tidak Ditampilkan') + ' ';\n" +
        "          const skillsTail = card.skills.length ? ' | Skills: ' + card.skills.join(', ') : '';\n" +
        "          card.text = (prefix + '| ' + flat.slice(0, 220) + skillsTail).slice(0, 400);\n" +
        "        }\n" +
        "      } catch (e) { /* detail is best-effort; card keeps title/url */ }\n" +
        "    }\n" +
        "  };\n" +
        "  const pool = [];\n" +
        "  for (let i = 0; i < Math.min(A.concurrency, cards.length); i++) pool.push(worker());\n" +
        "  await Promise.all(pool);\n" +
        "  return { cards, totalDocs: Number(data.totalDocs) || 0, totalPages: Number(data.totalPages) || 0, page: Number(data.page) || 0 };\n" +
        "})()"
    );

    deallsState.total = payload.totalDocs;
    deallsState.totalPages = payload.totalPages;
    deallsState.cache[deallsState.cursor] = payload.cards;
    return payload.cards;
  },

  // Real pagination against the same API: advance the cursor while the API
  // reports more pages (limit=50 per page).
  async loadMore(page) {
    if (deallsState.totalPages === null) return false;
    if (deallsState.cursor + 1 >= deallsState.totalPages) return false;
    deallsState.cursor += 1;
    return true;
  },

  async totalInPage(page) {
    return deallsState.total;
  },
};
