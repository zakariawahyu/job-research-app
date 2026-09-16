// job-apply/scripts/sweep.js
//
// Generic job-board sweep driver. Platform-specific behaviour lives in
// scripts/adapters/<platform>.js; this file owns navigation, retry, error
// classification and incremental persistence so every platform behaves identically.
//
// HOW TO RUN IT (from an Eval cell)
//   const driver  = read("job-apply/scripts/sweep.js");
//   const adapter = read("job-apply/scripts/adapters/glints.js");
//   const res = await tab.run(
//     adapter + "\n" + driver + "\nreturn await sweep(" + JSON.stringify({
//       platform: "glints",
//       queries: [{ kw: "export import", loc: "Jakarta Selatan" }],
//       outpath: "job-apply/raw/glints.json",
//     }) + ");", { timeout: 900 });
//
//   Adapter source is concatenated BEFORE the driver because both are plain
//   scripts in the same tab.run realm; the adapter publishes globalThis.__adapter.
//
// DRIVER RESPONSIBILITIES
//   - buildUrl() is called once per query, so an adapter never sees navigation.
//   - Per query: navigate, wait for readiness, extract, classify, timestamps.
//   - Persist after EVERY query with Bun.write, so a crash or a 429 never loses
//     the queries that already succeeded.
//   - Retry only transient failures (/429|Timeout|timeout|net::|ECONN/), backing
//     off 12s, 24s, 36s. Authwall, HTTP errors and empty pages are recorded, not
//     retried: they mean the session or the adapter is wrong, not the network.
//
// PER-QUERY RECORD
//   { kw, loc, tpr, url, n, cards, total, finalUrl, pgTitle, bodyLen, ms }
//   plus `retries` when it retried and/or `error` when the page failed:
//     HTTP status !== 200                          -> "HTTP <status>"
//     finalUrl matches authwall/login/checkpoint   -> "authwall redirect: <url>"
//     navigation threw                             -> "exception: <message>"
//     zero cards parsed                            -> "no cards parsed (bodyLen=<n>, title=<t>)"
//
// CONFIG
//   platform   adapter id; must match globalThis.__adapter.platform
//   queries    [{kw, loc, ...}] passed straight to adapter.buildUrl
//   outpath    JSON file written after every query
//   maxPages   pages per query (default 1); adapters opt in via loadMore()
//   dryRun     build URLs and return them without navigating
//   delayMs    pause between queries (default 1500)
//   readyMs    pause after DOMContentLoaded before extracting (default 3500)
//   timeoutMs  per-navigation timeout (default 45000)
//   retries    transient-failure retries per query (default 4)
//
// RETURNS
//   { written, pages, cards, errors, retried, errs, urls? }
//   dryRun returns { dryRun: true, urls, pages } and writes nothing.

async function sweep(cfg) {
  const {
    platform,
    queries,
    outpath,
    maxPages = 1,
    dryRun = false,
    delayMs = 1500,
    readyMs = 3500,
    timeoutMs = 45000,
    retries = 4,
    waitFn = (typeof wait === "function" ? wait : (ms) => new Promise((r) => setTimeout(r, ms))),
  } = cfg || {};

  const adapter = globalThis.__adapter;
  if (!adapter || adapter.platform !== platform) {
    throw new Error(
      "adapter mismatch: expected " + platform + ", got " + (adapter && adapter.platform)
    );
  }
  if (!Array.isArray(queries) || !queries.length) throw new Error("no queries given");
  if (!outpath) throw new Error("no outpath given");

  if (dryRun) {
    return { dryRun: true, pages: queries.length, urls: queries.map((q) => adapter.buildUrl(q)) };
  }

  const results = [];
  const errs = [];
  let retriedCount = 0;

  const TRANSIENT = /429|Timeout|timeout|net::|ECONN/;
  const AUTHWALL = /login|authwall|checkpoint|signup|sign-up/i;

  async function extractAll() {
    let cards = [];
    for (let p = 1; p <= maxPages; p++) {
      const got = await adapter.extractInPage(page);
      if (Array.isArray(got)) cards = cards.concat(got);
      if (p >= maxPages || typeof adapter.loadMore !== "function") break;
      const more = await adapter.loadMore(page);
      if (!more) break;
      await waitFn(delayMs);
    }
    return cards;
  }

  async function attempt(q) {
    const url = adapter.buildUrl(q);
    const started = Date.now();
    const rec = {
      kw: q.kw,
      loc: q.loc,
      tpr: q.tpr || "",
      url,
      n: 0,
      cards: [],
      total: null,
      finalUrl: "",
      pgTitle: "",
      bodyLen: 0,
      ms: 0,
    };
    try {
      const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      const status = resp ? resp.status() : 0;
      if (status !== 200) {
        rec.error = "HTTP " + status;
        rec.ms = Date.now() - started;
        return rec;
      }
      if (typeof adapter.waitReady === "function") await adapter.waitReady(page);
      else await waitFn(readyMs);

      rec.cards = await extractAll();
      rec.n = rec.cards.length;
      rec.finalUrl = page.url();
      rec.pgTitle = await page.title();
      rec.bodyLen = await page.evaluate("document.body.innerText.length");
      if (typeof adapter.totalInPage === "function") {
        try {
          rec.total = await adapter.totalInPage(page);
        } catch (e) {
          rec.total = null;
        }
      }
      if (AUTHWALL.test(rec.finalUrl)) rec.error = "authwall redirect: " + rec.finalUrl;
      else if (!rec.n) rec.error = "no cards parsed (bodyLen=" + rec.bodyLen + ", title=" + rec.pgTitle + ")";
    } catch (e) {
      rec.error = "exception: " + ((e && e.message) || String(e));
    }
    rec.ms = Date.now() - started;
    return rec;
  }

  for (const q of queries) {
    let rec = await attempt(q);
    let tries = 0;
    while (rec.error && TRANSIENT.test(rec.error) && tries < retries) {
      tries += 1;
      retriedCount += 1;
      await waitFn(12000 * tries);
      rec = await attempt(q);
    }
    if (tries) rec.retries = tries;
    results.push(rec);
    if (rec.error) {
      errs.push([rec.kw, rec.loc, rec.tpr, rec.error].join(" | "));
    }
    await Bun.write(outpath, JSON.stringify(results, null, 1));
    await waitFn(delayMs);
  }

  const cards = results.reduce((n, r) => n + r.n, 0);
  return {
    written: outpath,
    pages: results.length,
    cards,
    errors: results.filter((r) => r.error).length,
    retried: retriedCount,
    errs,
  };
}
