# omp-research — job-apply pipeline workspace

Personal job-search automation for Yunanda Lesta S (EXIM / export-import staff,
South/East Jakarta, IDR 7–9M). Current stage: research + scripted pipeline that
turns a CV into a scored, deduplicated, human-actionable listing tracker.
A future **app version** will wrap this same pipeline (see Roadmap).

## Hard rules

1. **No auto-apply.** The deliverable ends at `listings.csv` rows + portal URLs;
   the human applies manually. Never fill/submit application forms, never
   generate cover letters, unless the user explicitly builds that feature.
2. **`job-apply/listings.csv` is a live tracker.** `status`, `notes`,
   `first_seen` are user data: they must survive every re-run; listings that
   vanish from a crawl are kept with status `gone`, never dropped. `build_listings.py`
   already implements this — do not "regenerate" the CSV by hand or overwrite it
   outside the pipeline.
3. **Python: stdlib only.** No pip/uv/virtualenv. Node scripts run via Bun /
   `tab.run` in the harness, never as standalone daemons.
4. **Never delete or rewrite `job-apply/profile/<name>/`** — those are real
   Chrome user-data-dirs holding logged-in portal cookies (LinkedIn, JobStreet,
   Glints, Dealls, Kalibrr). Losing one means a manual re-login.

## Pipeline (phases, in order)

```
CV pdf/docx ──(1)──► profile.json ──(2)──► raw/<platform>.json ──(3)──► listings.csv + listings.md
             profile_from_cv.py      chrome.sh + sweep.js + adapters/      build_listings.py
```

1. **Profile** — `scripts/profile_from_cv.py <cv> [--out profile.json]` derives
   the candidate profile. Every derived leaf carries
   `{value, source, evidence}`; nothing is invented; salary/geo gaps are filled
   by the human and gated by `--confirm` (`profile_lib.validate()`).
2. **Sweep** — start a logged-in Chrome with
   `bash scripts/chrome.sh <profile> <port> [url]`, attach with
   `browser.open({ app: { cdp_url: "http://127.0.0.1:<port>" } })`, then run
   `scripts/adapters/<platform>.js` + `scripts/sweep.js` **concatenated** inside
   one `tab.run` (the adapter publishes `globalThis.__adapter`). Retry only on
   transient errors; authwall/HTTP/empty results are recorded, not retried.
   Output is persisted after every query → safe to interrupt.
3. **Build** — `python3 scripts/build_listings.py` replays `raw/*.json` through
   scoring, cross-portal dedupe (winner = lowest `PLATFORM_PREF`, i.e. cheapest
   apply path) and location scoping; writes `listings.csv` (deliverable) and
   `listings.md` (human ranking).

Side track (optional, not part of the pipeline): `cv/CV_*.{html,pdf,docx}` +
`scripts/build_cv.sh` — HTML master is the source of truth; the script rebuilds
PDF+DOCX and fails the build on ATS rules (2 pages, <400 KB, keywords, single
"Present" entry).

## Layout

| Path | Role |
| --- | --- |
| `job-apply/profile.json` | confirmed candidate profile (pipeline contract) |
| `job-apply/raw/` | per-platform sweeps; `_smoke_*.json` are adapter test runs, not pipeline input |
| `job-apply/listings.csv` / `.md` | the deliverables |
| `job-apply/profile/` | Chrome user-data-dirs (logins) + `chrome.log`/`chrome.pid` |
| `job-apply/scripts/adapters/*.js` | per-portal URL grammar + card extractor (one per platform) |
| `job-apply/scripts/push_to_app.py` | bridge: replays `raw/*.json` into the app's `POST /api/import` |
| `job-apply/scripts/profile_lib.py` | shared lexicon, `queries_for()`, validate, `cv_text()` |
| `job-apply/inbox/` | CV drop zone |

## Verification

- Before touching the pipeline: `bash job-apply/scripts/env_check.sh` (exit 0 =
  all core prerequisites present).
- After changing `build_listings.py` / `profile_lib.py` / scoring / dedupe:
  `python3 job-apply/scripts/test_pipeline.py` — every test pins a defect that
  actually happened; a failure means a regression in the deliverable, not a
  flaky test.
- New/changed adapter: run it against a real page and check the produced
  `raw/<platform>.json` record shape (`kw loc tpr url n cards total finalUrl`).

## App version — `jobquest/` (built)

Next.js 15 app over the same pipeline; deploy target Vercel (free) + Neon/Supabase
Postgres (set `DATABASE_URL`; falls back to local `.data/jobquest.db` via
`node:sqlite`). Per-user accounts, CV upload → profile derivation, async
per-user crawl (Vercel Cron `*/30` + per-user interval; one portal staggered per
tick), suggestion ranking, apply-tracking UI.

- Scoring/dedupe/tracker semantics are a 1:1 port of `build_listings.py`
  (`jobquest/src/lib/core.mjs`); regressions live in `src/lib/core.test.mjs`
  (`npm test`). Proven equivalent by replaying `raw/*.json` → identical top-40
  rank+score vs the reference `listings.csv`.
- Hosted crawlers: glints (hydrate JSON), dealls (public API), kalibrr (hydrate
  JSON), linkedin (guest API). **JobStreet stays 403 from servers** — feed it
  with `python3 job-apply/scripts/push_to_app.py --base <url> --key <api_key>`
  after a local sweep (per-user API key in the app's Pengaturan page).
- Keep the `profile.json` contract byte-compatible in both directions
  (`GET /api/cv` downloads it; `POST /api/profile` accepts an edited one).
- When changing the Python lexicon/scoring, mirror it into
  `jobquest/src/lib/lexicon.mjs` / `core.mjs` and re-run both test suites.
