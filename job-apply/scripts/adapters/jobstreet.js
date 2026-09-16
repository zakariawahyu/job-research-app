// job-apply/scripts/adapters/jobstreet.js
//
// JobStreet Indonesia (id.jobstreet.com) adapter for scripts/sweep.js.
//
// URL grammar:   https://id.jobstreet.com/id/jobs?keywords=<kw>&where=<loc>
//                (the site 302s to a slug URL, e.g. /id/export-import-jobs/in-Jakarta-Selatan;
//                 the driver records the final URL)
// Results page:  server-rendered DOM, ~30 cards, no hydration JSON to mine.
//
// Card DOM (verified 2026-09-16 against id.jobstreet.com):
//   article[data-automation="normalJob"][data-job-id="94312548"][aria-label=<title>]
//     [data-automation="jobTitle"]              -> title
//     [data-automation="jobCompany"]            -> company
//     [data-automation="jobCardLocation"]       -> loc ("Jakarta Selatan, Jakarta Raya")
//     [data-automation="jobSalary"]             -> salary display text ("Rp 5.500.000 – Rp 6.000.000 per month")
//     [data-automation="jobListingDate"]        -> date ("25 hari yang lalu\n•\nSegera ditutup")
//     [data-automation="jobSubClassification"]  -> category
//     [data-automation="jobClassification"]     -> industry (wrapped in parens)
//     a[data-automation="job-list-view-job-link"] href=/id/job/<id>?type=standard&ref=...
//   A direct child div holds the English relative-age line ("Listed more than fifteen days ago");
//   it carries no data-automation, so it is matched by its text prefix.
//
// Pure adapter: no imports, publishes globalThis.__adapter, safe to concatenate before sweep.js.

(function () {
  "use strict";

  const ORIGIN = "https://id.jobstreet.com";
  const CARD_SEL = 'article[data-automation="normalJob"]';

  // Runs inside the page realm. Kept as a string on purpose: serializing a function
  // whose source carries regex literals into the tab realm has bitten this repo before.
  const EXTRACT_JS = String.raw`(() => {
  var ORIGIN = "https://id.jobstreet.com";
  var arts = document.querySelectorAll('article[data-automation="normalJob"]');
  var out = [];
  for (var i = 0; i < arts.length; i++) {
    var art = arts[i];
    var raw = function (sel) {
      var el = art.querySelector(sel);
      if (!el) return "";
      var t = el.innerText;
      if (t == null) t = el.textContent;
      return String(t == null ? "" : t).trim();
    };
    var one = function (sel) {
      var t = raw(sel);
      return t ? t.split(/[\s\u00a0]+/).join(" ").trim() : "";
    };

    var id = String(art.getAttribute("data-job-id") || "").trim();
    var title = one('[data-automation="jobTitle"]');
    if (!title) title = String(art.getAttribute("aria-label") || "").trim();

    var url = id ? ORIGIN + "/id/job/" + id : "";
    if (!url) {
      var a = art.querySelector('a[data-automation="job-list-view-job-link"]') ||
              art.querySelector('a[data-automation="job-list-item-link-overlay"]') ||
              art.querySelector('a[href*="/id/job/"]');
      if (a) {
        var href = String(a.href || a.getAttribute("href") || "").split("#")[0].split("?")[0];
        if (href.charAt(0) === "/") href = ORIGIN + href;
        url = href;
      }
    }
    if (!title || !url) continue;

    var blob = art.innerText;
    if (blob == null) blob = art.textContent;
    blob = String(blob == null ? "" : blob).split(/[\s\u00a0]+/).join(" ").trim();

    var ageLine = "";
    var kids = art.children;
    for (var k = 0; k < kids.length; k++) {
      var kt = kids[k].innerText;
      if (kt == null) kt = kids[k].textContent;
      kt = String(kt == null ? "" : kt).trim();
      if (/^(listed|posted|diiklankan)\b/i.test(kt)) { ageLine = kt; break; }
    }

    var industry = one('[data-automation="jobClassification"]');
    if (industry.charAt(0) === "(" && industry.charAt(industry.length - 1) === ")")
      industry = industry.slice(1, -1);

    out.push({
      id: id,
      title: title,
      url: url,
      company: one('[data-automation="jobCompany"]'),
      loc: one('[data-automation="jobCardLocation"]') || one('[data-automation="jobLocation"]'),
      salary: raw('[data-automation="jobSalary"]'),
      date: raw('[data-automation="jobListingDate"]'),
      age_line: ageLine,
      category: one('[data-automation="jobSubClassification"]'),
      industry: industry,
      text: blob
    });
  }
  return JSON.stringify(out);
})()`;

  const COUNT_JS = 'document.querySelectorAll(\'article[data-automation="normalJob"]\').length';

  const WORD_NUM = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
    fifty: 50, sixty: 60,
  };

  // "twenty three" -> 23, "fifteen" -> 15, "list of unrelated words" -> null.
  function spelledNumber(s) {
    const toks = String(s).toLowerCase().replace(/[-\u2010-\u2015]/g, " ").split(/[^a-z]+/);
    let sum = 0;
    for (let i = 0; i < toks.length; i++) {
      if (Object.prototype.hasOwnProperty.call(WORD_NUM, toks[i])) sum += WORD_NUM[toks[i]];
    }
    return sum > 0 ? sum : null;
  }

  // Posting age in whole days. Mirrors the repo convention in build_listings.parse_age:
  // "more than N" means at least N+1; minutes/hours are 0 (fresh), never negative.
  function ageDays(raw) {
    if (!raw) return null;
    const s = String(raw).toLowerCase().replace(/\u00a0/g, " ").trim();
    if (!s) return null;
    if (/(today|hari ini|baru saja|just now|just posted)/.test(s)) return 0;
    if (/(yesterday|kemarin)/.test(s)) return 1;

    const dm = s.match(/(\d+)/);
    let n = dm ? parseInt(dm[1], 10) : spelledNumber(s);
    if (n == null || !isFinite(n)) return null;

    if (/(menit|minute|minutes|mins?\b)/.test(s)) return 0;
    if (/(jam|hour|hours|hrs?\b)/.test(s)) return 0;

    let mult;
    if (/(hari|day|days)/.test(s)) mult = 1;
    else if (/(minggu|week|weeks)/.test(s)) mult = 7;
    else if (/(bulan|month|months)/.test(s)) mult = 30;
    else if (dm) mult = 1;
    else return null;

    const days = n * mult;
    return /(more than|lebih dari|over)/.test(s) ? days + 1 : days;
  }

  // IDR bounds from display text; accepts both "5.500.000" and "6,000,000".
  // Range filter matches build_listings.SALARY_RE's 1e6..2e8 IDR sanity window.
  function salaryBounds(text) {
    if (!text) return [null, null];
    const re = /(\d[\d.,]*)/g;
    const vals = [];
    let m;
    while ((m = re.exec(String(text))) !== null) {
      let t = m[1];
      const parts = t.split(/[.,]/);
      if (parts.length > 1 && parts[parts.length - 1].length === 3) t = parts.join("");
      else t = t.replace(/[.,]/g, "");
      const v = parseInt(t, 10);
      if (isFinite(v) && v >= 1000000 && v <= 200000000) vals.push(v);
    }
    if (!vals.length) return [null, null];
    return [Math.min.apply(null, vals), Math.max.apply(null, vals)];
  }

  function normalize(r) {
    if (!r || !r.title || !r.url) return null;
    const card = {
      title: r.title,
      url: r.url,
      company: r.company || "",
      loc: r.loc || "",
      salary: r.salary || "",
      date: r.date || "",
      text: r.text || "",
      source: "jobstreet",
    };
    if (r.id) card.id = r.id;
    if (r.category) card.category = r.category;
    if (r.industry) card.industry = r.industry;

    // The Indonesian date field is the ground-truth `date` text; the English age line
    // is the fallback when a layout drops jobListingDate.
    let age = ageDays(card.date);
    if (age == null) age = ageDays(r.age_line);
    if (age != null) card.posted_age_days = age;

    const bounds = salaryBounds(card.salary);
    if (bounds[0] != null) {
      card.salary_min = bounds[0];
      card.salary_max = bounds[1];
    }
    return card;
  }

  globalThis.__adapter = {
    platform: "jobstreet",

    buildUrl(q) {
      const kw = q && q.kw != null ? String(q.kw).trim() : "";
      const loc = q && q.loc != null ? String(q.loc).trim() : "";
      const params = [];
      if (kw) params.push("keywords=" + encodeURIComponent(kw));
      if (loc) params.push("where=" + encodeURIComponent(loc));
      return ORIGIN + "/id/jobs" + (params.length ? "?" + params.join("&") : "");
    },

    // Poll for the first server-rendered card, then a short settle for the rest of the list.
    async waitReady(page) {
      const deadline = Date.now() + 25000;
      for (;;) {
        let n = 0;
        try {
          n = await page.evaluate(COUNT_JS);
        } catch (e) {
          n = 0;
        }
        if (n > 0) break;
        if (Date.now() >= deadline) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      await new Promise((r) => setTimeout(r, 900));
    },

    async extractInPage(page) {
      const raw = await page.evaluate(EXTRACT_JS);
      const rows = JSON.parse(raw);
      const cards = [];
      const seen = new Set();
      for (const r of rows) {
        const card = normalize(r);
        if (!card || seen.has(card.url)) continue;
        seen.add(card.url);
        cards.push(card);
      }
      return cards;
    },
  };
})();
