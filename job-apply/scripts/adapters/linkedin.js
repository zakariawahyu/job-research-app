// job-apply/scripts/adapters/linkedin.js
//
// LinkedIn Jobs adapter for the generic sweep driver (scripts/sweep.js).
//
// This is a standalone script with no imports. It is concatenated BEFORE sweep.js
// into one tab.run realm, where it publishes globalThis.__adapter; the driver then
// owns navigation, retry, error classification and persistence.
//
//   const driver  = read("job-apply/scripts/sweep.js");
//   const adapter = read("job-apply/scripts/adapters/linkedin.js");
//   const res = await tab.run(
//     adapter + "\n" + driver + "\nreturn await sweep(" + JSON.stringify({
//       platform: "linkedin",
//       queries: [{ kw: "export import", loc: "Jakarta Selatan" }],
//       outpath: "job-apply/raw/linkedin.json",
//     }) + ");", { timeout: 900 });
//
// PORTED FROM
//   scripts/linkedin_extract.js  (selectors, URL normalisation, dedupe, `text` blob)
//   scripts/sweep_linkedin.js    (search-URL grammar, tpr default, authwall handling
//                                 which now lives in the driver's AUTHWALL regex)
//   Both are left untouched; this file is the single adapter used by the new driver.
//
// QUERY URL GRAMMAR (recovered from the old sweep, byte-identical output)
//   https://www.linkedin.com/jobs/search?keywords=<kw>&location=<City Name>,<geoId>&f_TPR=<tpr>
//   keywords/location are encodeURIComponent'd (spaces -> %20, the comma before the
//   geoId -> %2C). tpr defaults to r604800 (7 days); r2592000 = 30 days.
//
// CARD FIELDS
//   Always present (baseline field set of raw/linkedin.json):
//     title, company, loc, salary, date, datetime, url, text
//   Added when derivable, for the new scoring stage:
//     posted_age_days (from the <time datetime> attr, else the relative text),
//     salary_min / salary_max (IDR numbers parsed out of the salary display text),
//     id (trailing numeric job id from the URL), source ("linkedin").
//   Cards with an empty title and cards without a /jobs/view/ URL are dropped.
//
// LOAD MORE
//   The old sweep had no load-more code; raw/linkedin.json's 56-60 cards per page
//   and 0 intra-page duplicate URLs show that yield came from the page's own static
//   render, not from paging. loadMore() is therefore a new, bounded implementation of
//   the two mechanisms LinkedIn actually uses: the "See more jobs" button and
//   lazy-load on scrolling the results container to its bottom. It returns true only
//   if the card count grew, so the driver stops as soon as paging dries up. Keep
//   `maxPages: 1` (the driver default) unless more than the static render is needed.
//
// DEDUPE CONTRACT (important)
//   The driver re-extracts the whole page after every loadMore() and concats, so a
//   naive extractInPage() would return the earlier cards twice. __liExtractInPage()
//   therefore returns each URL at most once per query, and buildUrl() (called once
//   per driver attempt, before navigation) resets that set. With maxPages: 1 the
//   behaviour is identical to the old extractor: every card of the page, once.

// ---------------------------------------------------------------------------
// Config: geoIds and tpr values recovered from the old sweep's query list.
// ---------------------------------------------------------------------------
const __liGEO = {
  "Jakarta Selatan": "078b37b2-e791-4739-958e-c29192e5df3e",
  "Jakarta Timur": "3d6ac5e8-f12d-40cd-823d-44597402ea3b",
  "Jakarta": "78d63064-78a1-4577-8516-036a6c5e903e",
};
const __liDEFAULT_TPR = "r604800";
const __liAUTHWALL = new RegExp("login|authwall|checkpoint|signup|sign-up|masuk", "i");
const __liSTATE = { seen: new Set() };

function __liSleep(ms) {
  if (typeof wait === "function") return wait(ms);
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// In-page helpers. These are serialised into the page via Function#toString and
// page.evaluate(<string>), so they MUST be self-contained and MUST NOT contain
// regex literals: build every RegExp with the RegExp constructor from a string.
// ---------------------------------------------------------------------------
function __liExtractCardsInPage() {
  var RX_SPACE = new RegExp("\\s+", "g");
  var RX_NUM = new RegExp("\\d[\\d.,]*", "g");
  var RX_THOUSANDS = new RegExp("^\\d{1,3}([.,]\\d{3})+$");
  var RX_ISO = new RegExp("^(\\d{4})-(\\d{2})-(\\d{2})");
  var RX_ID = new RegExp("(\\d{5,})/?$");
  var RX_DAY = new RegExp("(\\d+)\\s*\\+?\\s*(day|days|hari)");
  var RX_WEEK = new RegExp("(\\d+)\\s*\\+?\\s*(week|weeks|minggu)");
  var RX_MONTH = new RegExp("(\\d+)\\s*\\+?\\s*(month|months|bulan)");
  var SELECTORS = "div.base-card, li .base-card, .job-search-card";

  function clean(s) {
    return String(s == null ? "" : s).replace(RX_SPACE, " ").trim();
  }
  function pick(root, sels) {
    for (var i = 0; i < sels.length; i++) {
      var el = root.querySelector(sels[i]);
      if (el) {
        var t = clean(el.innerText);
        if (t) return t;
      }
    }
    return "";
  }
  function toNum(s) {
    var t = RX_THOUSANDS.test(s) ? s.split(".").join("").split(",").join("") : s;
    var n = Number(t);
    return isFinite(n) ? n : null;
  }
  function ageDays(datetime, dateText) {
    var m = RX_ISO.exec(datetime || "");
    if (m) {
      var at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      var now = new Date();
      var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      var d = Math.round((today - at) / 86400000);
      if (d >= 0 && d <= 730) return d;
    }
    var t = clean(dateText).toLowerCase();
    var r;
    if (t === "today" || t === "just now" || t.indexOf("baru") === 0) return 0;
    r = RX_DAY.exec(t);
    if (r) return Number(r[1]);
    r = RX_WEEK.exec(t);
    if (r) return Number(r[1]) * 7;
    r = RX_MONTH.exec(t);
    if (r) return Number(r[1]) * 30;
    return null;
  }

  var cards = [];
  var seen = {};
  var nodes = document.querySelectorAll(SELECTORS);
  for (var i = 0; i < nodes.length; i++) {
    var card = nodes[i];
    var a = card.querySelector("a.base-card__full-link") || card.querySelector("a[href*='/jobs/view/']");
    if (!a) continue;
    var url = a.getAttribute("href") || "";
    if (url.indexOf("//") === 0) url = "https:" + url;
    else if (url.charAt(0) === "/") url = "https://www.linkedin.com" + url;
    url = url.split("?")[0].split("#")[0];
    if (url.indexOf("http") !== 0) continue;
    if (url.indexOf("/jobs/view/") === -1) continue;
    if (seen[url]) continue;

    var title = pick(card, [
      "h3.base-search-card__title",
      ".base-search-card__title",
      "[class*='job-search-card__title']",
      "h3",
    ]);
    if (!title) continue;
    seen[url] = 1;

    var company = pick(card, ["h4.base-search-card__subtitle", ".base-search-card__subtitle", "h4"]);
    var loc = pick(card, [".job-search-card__location", ".base-search-card__metadata .job-search-card__location"]);
    var salary = pick(card, [".job-search-card__salary-info", ".job-search-card__salary"]);
    var timeEl = card.querySelector("time");
    var date = clean(timeEl ? timeEl.innerText : "");
    var datetime = timeEl ? clean(timeEl.getAttribute("datetime")) : "";

    var amounts = salary ? salary.match(RX_NUM) : null;
    var vals = [];
    if (amounts) {
      for (var k = 0; k < amounts.length; k++) {
        var v = toNum(amounts[k]);
        if (v !== null && v >= 1000 && v < 1e10) vals.push(v);
      }
    }
    if (vals.length > 1 && vals[0] > vals[1]) vals = [vals[1], vals[0]];

    var age = ageDays(datetime, date);
    var idm = RX_ID.exec(url);

    var out = {
      title: title,
      company: company,
      loc: loc,
      salary: salary,
      date: date,
      datetime: datetime,
      url: url,
      text: clean(card.innerText).slice(0, 400),
      source: "linkedin",
    };
    if (vals.length) {
      out.salary_min = vals[0];
      out.salary_max = vals.length > 1 ? vals[1] : vals[0];
    }
    if (age !== null) out.posted_age_days = age;
    if (idm) out.id = idm[1];
    cards.push(out);
  }
  return cards;
}

function __liCountCardsInPage() {
  return document.querySelectorAll("div.base-card, li .base-card, .job-search-card").length;
}

function __liClickMoreInPage() {
  var RX = new RegExp("see more jobs|show more|tampilkan lebih|lihat lebih|muat lebih", "i");
  var list = document.querySelector(".jobs-search-results-list") || document.querySelector(".jobs-search__results-list");
  if (list) {
    list.scrollTop = list.scrollHeight;
    try {
      if (list.lastElementChild) list.lastElementChild.scrollIntoView({ block: "end" });
    } catch (e) {}
  }
  var btn = document.querySelector("button.infinite-scroller__show-more-button");
  if (!btn) btn = document.querySelector("button.jobs-search-results-list__loading-button");
  if (!btn) {
    var all = document.querySelectorAll("button, a[role='button']");
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.disabled) continue;
      var label = (el.getAttribute("aria-label") || "") + " " + (el.innerText || "");
      if (RX.test(label)) {
        btn = el;
        break;
      }
    }
  }
  if (!btn) return 0;
  try {
    btn.scrollIntoView({ block: "center" });
  } catch (e) {}
  btn.click();
  return 1;
}

function __liScrollBottomInPage() {
  var list = document.querySelector(".jobs-search-results-list") || document.querySelector(".jobs-search__results-list");
  if (list) list.scrollTop = list.scrollHeight;
  window.scrollTo(0, document.body ? document.body.scrollHeight : 0);
  return list ? list.scrollTop : window.scrollY;
}

function __liTotalInPage() {
  var el = document.querySelector(".results-context-header__job-count");
  return el ? el.innerText || "" : "";
}

// ---------------------------------------------------------------------------
// Adapter surface
// ---------------------------------------------------------------------------

// Called once per driver attempt, before navigation: this is also where the
// per-query dedupe set is reset.
function buildUrl(q) {
  __liSTATE.seen = new Set();
  var kw = encodeURIComponent(String((q && q.kw) || ""));
  var loc = String((q && q.loc) || "");
  var geo = (q && q.geoId) || __liGEO[loc] || "";
  var location = geo ? encodeURIComponent(loc + "," + geo) : encodeURIComponent(loc);
  var tpr = (q && q.tpr) || __liDEFAULT_TPR;
  return "https://www.linkedin.com/jobs/search?keywords=" + kw + "&location=" + location + "&f_TPR=" + tpr;
}

async function extractInPage(page) {
  var raw = await page.evaluate("(" + __liExtractCardsInPage.toString() + ")()");
  var out = [];
  var seen = __liSTATE.seen;
  var list = raw || [];
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    if (!c || !c.url || !c.title || !String(c.title).trim()) continue;
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}

// Wait for the result list to render. Returns early on an authwall/login wall so
// the driver can record "authwall redirect: <url>" instead of stalling.
async function waitReady(page) {
  var deadline = Date.now() + 18000;
  var soft = 0;
  while (Date.now() < deadline) {
    var st = null;
    try {
      st = await page.evaluate(
        "(() => { var b = document.body; return { cards: (" +
          __liCountCardsInPage.toString() +
          ")(), body: b ? b.innerText.length : 0, title: document.title, url: location.href }; })()"
      );
    } catch (e) {
      st = null;
    }
    if (st) {
      if (st.cards > 0) {
        await __liSleep(800);
        return;
      }
      if (__liAUTHWALL.test(st.url + " " + st.title)) return;
      soft += 1;
      if (soft >= 12 && st.body > 400) return;
    } else {
      soft += 1;
      if (soft >= 24) return;
    }
    await __liSleep(400);
  }
}

// Reveal the next batch of cards. Returns true only if the DOM gained cards.
async function loadMore(page) {
  var before = 0;
  try {
    before = await page.evaluate("(" + __liCountCardsInPage.toString() + ")()");
  } catch (e) {
    return false;
  }
  var clicked = 0;
  try {
    clicked = await page.evaluate("(" + __liClickMoreInPage.toString() + ")()");
  } catch (e) {
    clicked = 0;
  }
  if (!clicked) {
    try {
      await page.evaluate("(" + __liScrollBottomInPage.toString() + ")()");
    } catch (e) {}
  }
  var deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    await __liSleep(700);
    var now = before;
    try {
      now = await page.evaluate("(" + __liCountCardsInPage.toString() + ")()");
    } catch (e) {
      continue;
    }
    if (now > before) {
      await __liSleep(500);
      return true;
    }
  }
  return false;
}

async function totalInPage(page) {
  var txt = null;
  try {
    txt = await page.evaluate("(" + __liTotalInPage.toString() + ")()");
  } catch (e) {
    return null;
  }
  var digits = String(txt == null ? "" : txt).replace(new RegExp("[^0-9]", "g"), "");
  return digits ? Number(digits) : null;
}

globalThis.__adapter = {
  platform: "linkedin",
  buildUrl: buildUrl,
  extractInPage: extractInPage,
  waitReady: waitReady,
  loadMore: loadMore,
  totalInPage: totalInPage,
};
