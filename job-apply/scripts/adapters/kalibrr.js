// job-apply/scripts/adapters/kalibrr.js
//
// Kalibrr adapter. Standalone script: no imports, concatenated before sweep.js
// inside a tab.run realm, publishes globalThis.__adapter.
//
// Site shape (verified live 2026-09-16):
//   Listing: https://www.kalibrr.com/home/te/<kw-slug>[-jakarta]
//     -> server-rendered Next.js page; every card is in
//        JSON.parse(document.getElementById('__NEXT_DATA__').textContent)
//          .props.pageProps.jobs          (15 items per page)
//        props.pageProps.count is the total match count for the query.
//        props.pageProps.jobBoardCorrection.jobs repeats the same 15 items;
//        we never read it (would duplicate every card).
//   Item keys: id, name, slug, company{code,name,industry,...}, companyInfo,
//     baseSalary, maximumSalary, salaryCurrency, salaryInterval, salaryShown,
//     googleLocation.addressComponents{city,region,country}, workExperience,
//     educationLevel, function, qualifications, description, createdAt,
//     activationDate, applicationEndDate, isWorkFromHome, isHybrid, tenure,
//     numberOfOpenings, applyRedirectUrl, jobSdsSkills[].sdsSkill.name,
//     perks, photoUrls, esRecruiterLastSeen.
//   Public job URL: https://www.kalibrr.com/c/<company.code>/jobs/<id>/<slug>
//     (company.code === companyInfo.code; verified HTTP 200).
//
// workExperience / educationLevel are opaque numeric enums with no label
// table in the payload, so they are not emitted (do not guess).

globalThis.__adapter = (function () {
  var BASE = "https://www.kalibrr.com";

  // ---- page-side probes (string expressions: no closures cross the boundary) --

  var PAYLOAD_PROBE =
    '(() => {' +
    '  var el = document.getElementById("__NEXT_DATA__");' +
    '  if (!el) return null;' +
    '  try {' +
    '    var pp = JSON.parse(el.textContent).props.pageProps;' +
    '    if (!pp || !Array.isArray(pp.jobs)) return null;' +
    '    return { count: (typeof pp.count === "number" ? pp.count : null), jobs: pp.jobs };' +
    '  } catch (e) { return null; }' +
    '})()';

  var COUNT_PROBE =
    '(() => {' +
    '  var el = document.getElementById("__NEXT_DATA__");' +
    '  if (!el) return null;' +
    '  try {' +
    '    var c = JSON.parse(el.textContent).props.pageProps.count;' +
    '    return (typeof c === "number" ? c : null);' +
    '  } catch (e) { return null; }' +
    '})()';

  // ---- helpers ---------------------------------------------------------------

  function sleep(ms) {
    if (typeof wait === "function") return wait(ms);
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function stripHtml(html) {
    if (html === null || html === undefined) return "";
    return String(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(p|li|ul|ol|div|h[1-6]|tr|td|table|section)>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/gi, "'")
      .replace(/&ldquo;|&rdquo;/gi, '"')
      .replace(/&mdash;/gi, "-")
      .replace(/&ndash;/gi, "-")
      .replace(/&hellip;/gi, "...")
      .replace(/\s+/g, " ")
      .trim();
  }

  function money(n) {
    return "Rp\u00a0" + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function intervalSuffix(iv) {
    if (!iv) return "";
    var s = String(iv).toLowerCase();
    if (s.indexOf("month") === 0) return " / bulan";
    if (s.indexOf("year") === 0) return " / tahun";
    if (s.indexOf("day") === 0) return " / hari";
    if (s.indexOf("hour") === 0) return " / jam";
    return " / " + iv;
  }

  function relTime(iso, now) {
    var t = Date.parse(iso);
    if (isNaN(t)) return "";
    var m = Math.round((now - t) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + (m === 1 ? " minute ago" : " minutes ago");
    var h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
    var d = Math.round(h / 24);
    return d + (d === 1 ? " day ago" : " days ago");
  }

  function dayMon(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return "";
    return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
  }

  function ageDays(iso, now) {
    var t = Date.parse(iso);
    if (isNaN(t)) return null;
    return Math.max(0, Math.floor((now - t) / 86400000));
  }

  function slugify(s) {
    return String(s === null || s === undefined ? "" : s)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function salaryOf(j) {
    var min = (typeof j.baseSalary === "number" && j.baseSalary > 0) ? j.baseSalary : null;
    var max = (typeof j.maximumSalary === "number" && j.maximumSalary > 0) ? j.maximumSalary : null;
    if (j.salaryShown === false || (min === null && max === null)) {
      return { salary: "Gaji Tidak Diumumkan", min: null, max: null };
    }
    var sfx = intervalSuffix(j.salaryInterval);
    var text;
    if (min !== null && max !== null) text = money(min) + " - " + money(max) + sfx;
    else if (min !== null) text = "Dari " + money(min) + sfx;
    else text = "Hingga " + money(max) + sfx;
    return { salary: text, min: min, max: max };
  }

  function mapJob(j, now) {
    if (!j || !j.name || !j.id) return null;
    var ccode = (j.company && j.company.code) ||
                (j.companyInfo && j.companyInfo.code) || "";
    var slug = j.slug || slugify(j.name);
    if (!ccode || !slug) return null;
    if (!String(j.name).trim()) return null;

    var addr = (j.googleLocation && j.googleLocation.addressComponents) || {};
    var loc = [addr.city, addr.country].filter(Boolean).join(", ");

    var sal = salaryOf(j);

    var dateParts = [];
    if (j.esRecruiterLastSeen) {
      var rel = relTime(j.esRecruiterLastSeen, now);
      if (rel) dateParts.push("Rekruter terakhir aktif " + rel);
    } else if (j.activationDate) {
      var relA = relTime(j.activationDate, now);
      if (relA) dateParts.push("Posted " + relA);
    }
    if (j.applicationEndDate) {
      var dm = dayMon(j.applicationEndDate);
      if (dm) dateParts.push("Apply before " + dm);
    }

    var text = [stripHtml(j.description), stripHtml(j.qualifications)]
      .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

    var skills = [];
    if (Array.isArray(j.jobSdsSkills)) {
      for (var i = 0; i < j.jobSdsSkills.length; i++) {
        var s = j.jobSdsSkills[i];
        var nm = s && s.sdsSkill && s.sdsSkill.name;
        if (nm && skills.indexOf(nm) === -1) skills.push(nm);
      }
    }

    var card = {
      title: String(j.name).trim(),
      url: BASE + "/c/" + ccode + "/jobs/" + j.id + "/" + slug,
      company: (j.company && j.company.name) || j.companyName || "",
      loc: loc,
      salary: sal.salary,
      date: dateParts.join(" | "),
      text: text,
      id: j.id,
      job_type: j.tenure || "",
      work_arrangement: j.isWorkFromHome ? "Remote" : (j.isHybrid ? "Hybrid" : "On-site"),
      industry: (j.companyInfo && j.companyInfo.industry) ||
                (j.company && j.company.industry) || "",
      category: j.function || "",
      source: "kalibrr"
    };
    if (sal.min !== null && sal.max !== null) {
      card.salary_min = Math.round(Math.min(sal.min, sal.max));
      card.salary_max = Math.round(Math.max(sal.min, sal.max));
    } else if (sal.min !== null) {
      card.salary_min = Math.round(sal.min);
    } else if (sal.max !== null) {
      card.salary_max = Math.round(sal.max);
    }
    var age = ageDays(j.activationDate || j.createdAt, now);
    if (age !== null) card.posted_age_days = age;
    if (skills.length) card.skills = skills;
    return card;
  }

  // ---- contract --------------------------------------------------------------

  return {
    platform: "kalibrr",

    // q = {kw, loc}. Jakarta loc -> "-jakarta" city slug variant, otherwise the
    // bare keyword slug (which is the site's country-wide "Indonesia" search).
    // The old sweep did the same for every non-Jakarta loc, including
    // "Indonesia" and the "logistics-supply-chain" category slug.
    buildUrl: function (q) {
      var kw = slugify(q && q.kw);
      var loc = String((q && q.loc) || "");
      var tail = /jakarta/i.test(loc) ? kw + "-jakarta" : kw;
      if (!tail) throw new Error("kalibrr buildUrl: empty keyword");
      return BASE + "/home/te/" + tail;
    },

    async waitReady(page) {
      var deadline = Date.now() + 25000;
      while (Date.now() < deadline) {
        var ok = await page.evaluate(
          '(() => {' +
          '  var el = document.getElementById("__NEXT_DATA__");' +
          '  if (!el) return false;' +
          '  try {' +
          '    var pp = JSON.parse(el.textContent).props.pageProps;' +
          '    return !!(pp && Array.isArray(pp.jobs) && pp.jobs.length);' +
          '  } catch (e) { return false; }' +
          '})()'
        );
        if (ok) { await sleep(300); return; }
        await sleep(400);
      }
    },

    async extractInPage(page) {
      var payload = await page.evaluate(PAYLOAD_PROBE);
      if (!payload || !Array.isArray(payload.jobs)) return [];
      var now = Date.now();
      var cards = [];
      for (var i = 0; i < payload.jobs.length; i++) {
        var card = mapJob(payload.jobs[i], now);
        if (card) cards.push(card);
      }
      return cards;
    },

    async totalInPage(page) {
      return await page.evaluate(COUNT_PROBE);
    }
  };
})();
