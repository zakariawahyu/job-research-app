// job-apply/scripts/adapters/glints.js
//
// Glints Indonesia adapter for scripts/sweep.js. Standalone: no imports, no
// top-level awaits; it is concatenated with the driver inside one tab.run realm
// and publishes globalThis.__adapter.
//
// WHY THE PAYLOAD AND NOT THE DOM
//   The explore page ships its first result page as Next.js hydration data:
//     JSON.parse(document.getElementById('__NEXT_DATA__').textContent)
//       .props.pageProps.initialJobs.jobsInPage   -> 30 job objects
//   That is structured and stable, whereas the rendered cards are Tailwind
//   soup with a "Load more" that does not exist (see loadMore note below).
//   The card slugs, however, are only in the DOM anchors, so the two are
//   merged: payload for data, anchors for the canonical URL slug.
//
// VERIFIED 2026-09-16 (live, keyword=export+import / Jakarta Selatan):
//   - jobsInPage length 30; initialJobs exposes {jobsInPage, expInfo, hasMore}
//     and NO total count, so totalInPage is intentionally omitted.
//   - scrolling to the bottom 4x left jobsInPage at 30 and the anchor count at
//     34, and there is no "Muat lebih banyak"/"Load more" control in the DOM.
//     A loadMore() that cannot be shown to add cards would silently waste a
//     navigation round-trip per page, so it is omitted (driver maxPages stays 1).
//   - https://glints.com/id/opportunities/jobs/<id> and any-slug variants all
//     answer 200 and redirect to the canonical /<slug>/<id> URL, so a slug
//     mismatch is harmless.
//
// CARD FIELDS mirror the previous pipeline's output
// (/tmp/jb-samples/glints.json): title, company, loc, salary, date, url, text,
// id, posted_at, posted_age_days, salary_min, salary_max, salary_mode, job_type,
// work_arrangement, education, exp_min, exp_max, industry, category, skills,
// source. `text` is synthesised (Glints exposes no description) with the same
// field order the old pipeline used.

const GLINTS_ORIGIN = "https://glints.com";

// Same geoIds the LinkedIn side uses; unknown locations fall back to a
// locationName-only search rather than sending a bogus filterLocationIds.
const GLINTS_GEO_IDS = {
  "jakarta selatan": "078b37b2-e791-4739-958e-c29192e5df3e",
  "jakarta timur": "3d6ac5e8-f12d-40cd-823d-44597402ea3b",
  "jakarta": "78d63064-78a1-4577-8516-036a6c5e903e",
};

// Glints' own query grammar uses "+" for spaces.
function glintsPlus(s) {
  return encodeURIComponent(String(s == null ? "" : s).trim()).replace(/%20/g, "+");
}

function glintsText(v) {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  return String(v.formattedName || v.name || "").trim();
}

function glintsSlug(s) {
  return String(s == null ? "" : s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function glintsRupiah(n) {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

function glintsNum(v) {
  return typeof v === "number" && isFinite(v) ? v : null;
}

function glintsCard(job, domSlug, now) {
  if (!job || typeof job !== "object") return null;
  const title = String(job.title == null ? "" : job.title).trim();
  const id = String(job.id == null ? "" : job.id).trim();
  if (!title || !id) return null;

  const slug = glintsSlug(domSlug) || glintsSlug(title) || "job";
  const url = GLINTS_ORIGIN + "/id/opportunities/jobs/" + slug + "/" + id;

  const co = job.company && typeof job.company === "object" ? job.company : null;
  const company = co ? String(co.name || co.brandName || "").trim() : "";
  const industry = co && co.industry ? String(co.industry.name || "").trim() : "";
  const category = job.hierarchicalJobCategory
    ? String(job.hierarchicalJobCategory.name || "").trim()
    : "";

  const skills = (Array.isArray(job.skills) ? job.skills : [])
    .map((s) => (s && s.skill && s.skill.name) || (typeof s === "string" ? s : ""))
    .filter((s) => s && String(s).trim())
    .map((s) => String(s).trim());

  const salaries = Array.isArray(job.salaries)
    ? job.salaries.filter((s) => s && typeof s === "object")
    : [];
  const showSalary = job.shouldShowSalary !== false;
  const mins = showSalary ? salaries.map((s) => glintsNum(s.minAmount)).filter((n) => n) : [];
  const maxs = showSalary ? salaries.map((s) => glintsNum(s.maxAmount)).filter((n) => n) : [];
  const salaryMin = mins.length ? Math.min.apply(null, mins) : null;
  const salaryMax = maxs.length ? Math.max.apply(null, maxs) : null;
  const salaryMode = showSalary
    ? String((salaries.find((s) => s.salaryType === "BASIC") || salaries[0] || {}).salaryMode || "")
    : "";
  let salary = "";
  if (salaryMin && salaryMax && salaryMin !== salaryMax) {
    salary = glintsRupiah(salaryMin) + " \u2013 " + glintsRupiah(salaryMax);
  } else if (salaryMax || salaryMin) {
    salary = glintsRupiah(salaryMax || salaryMin);
  }

  const postedAt = String(job.createdAt || job.updatedAt || "").trim();
  const created = Date.parse(postedAt);
  const ageDays = isNaN(created) ? null : Math.max(0, Math.floor((now - created) / 86400000));
  const date = ageDays === null ? "" : ageDays === 0 ? "Hari ini" : ageDays + " hari yang lalu";

  const place = job.location && typeof job.location === "object" ? job.location : {};
  const parents = Array.isArray(place.parents) ? place.parents.filter(Boolean) : [];
  const district = glintsText(job.citySubDivision) || glintsText(place);
  const city =
    glintsText(job.city) ||
    glintsText(parents.find((p) => p.administrativeLevelName === "City") || parents[0]);
  const locParts = [];
  if (district) locParts.push(district);
  if (city && city !== district) locParts.push(city);
  if (!locParts.length) {
    const country = glintsText(job.country);
    if (country) locParts.push(country);
  }
  const loc = locParts.join(", ");

  const expMin = glintsNum(job.minYearsOfExperience);
  const expMax = glintsNum(job.maxYearsOfExperience);
  const jobType = String(job.type || "").trim();
  const expText =
    expMin === null && expMax === null
      ? ""
      : (expMin === null ? "" : expMin) + "\u2013" + (expMax === null ? "" : expMax) + " tahun";

  const text = [title, company, loc, salary, jobType, expText, skills.join(", ")]
    .filter(Boolean)
    .join(" | ");

  return {
    title,
    url,
    id,
    company,
    loc,
    salary,
    salary_min: salaryMin,
    salary_max: salaryMax,
    salary_mode: salaryMode,
    date,
    posted_at: postedAt,
    posted_age_days: ageDays,
    text,
    skills,
    category,
    industry,
    education: String(job.educationLevel || "").trim(),
    exp_min: expMin,
    exp_max: expMax,
    job_type: jobType,
    work_arrangement: String(job.workArrangementOption || "").trim(),
    source: String(job.source || "").trim(),
  };
}

globalThis.__adapter = {
  platform: "glints",

  buildUrl(q) {
    const parts = ["keyword=" + glintsPlus(q && q.kw)];
    parts.push("country=ID");
    const loc = String((q && q.loc) || "").trim();
    if (loc) parts.push("locationName=" + glintsPlus(loc));
    const geo = GLINTS_GEO_IDS[loc.toLowerCase()];
    if (geo) parts.push("filterLocationIds=" + geo);
    return GLINTS_ORIGIN + "/id/opportunities/jobs/explore?" + parts.join("&");
  },

  async waitReady(page) {
    const deadline = Date.now() + 20000;
    for (;;) {
      const n = await page.evaluate(
        "(() => { var el = document.getElementById('__NEXT_DATA__'); if (!el) return 0;" +
          " var t = el.textContent || ''; if (t.indexOf('jobsInPage') === -1) return 0;" +
          " try { var j = JSON.parse(t).props.pageProps.initialJobs.jobsInPage;" +
          " return Array.isArray(j) ? j.length : 0; } catch (e) { return 0; } })()"
      );
      if (n > 0 || Date.now() > deadline) break;
      await new Promise((r) => setTimeout(r, 400));
    }
    // The slugged anchors hydrate a beat after the payload; they are optional
    // (glintsSlug(title) is the fallback), so this is a bounded courtesy wait.
    const anchorDeadline = Date.now() + 4000;
    for (;;) {
      const n = await page.evaluate(
        "document.querySelectorAll('a[href*=\"/opportunities/jobs/\"]').length"
      );
      if (n > 0 || Date.now() > anchorDeadline) break;
      await new Promise((r) => setTimeout(r, 300));
    }
  },

  async extractInPage(page) {
    const jobs = await page.evaluate(
      "(() => { var el = document.getElementById('__NEXT_DATA__'); if (!el) return [];" +
        " try { var pp = JSON.parse(el.textContent || '').props.pageProps;" +
        " var j = pp && pp.initialJobs && pp.initialJobs.jobsInPage;" +
        " return Array.isArray(j) ? j : []; } catch (e) { return []; } })()"
    );
    if (!Array.isArray(jobs) || !jobs.length) return [];

    const slugById = await page.evaluate(
      "(() => { var m = {}; var as = document.querySelectorAll('a[href*=\"/opportunities/jobs/\"]');" +
        " for (var i = 0; i < as.length; i++) { var h = as[i].getAttribute('href') || '';" +
        " var seg = h.split('/opportunities/jobs/')[1]; if (!seg) continue;" +
        " var parts = seg.split('?')[0].split('#')[0].split('/');" +
        " if (parts.length === 2 && parts[0] && parts[1] && parts[1].length === 36) m[parts[1]] = parts[0]; }" +
        " return m; })()"
    );

    const now = Date.now();
    const cards = [];
    for (const job of jobs) {
      const card = glintsCard(job, slugById ? slugById[job.id] : "", now);
      if (card) cards.push(card);
    }
    return cards;
  },
};
