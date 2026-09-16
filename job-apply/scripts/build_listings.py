#!/usr/bin/env python3
"""Replay raw/<platform>.json sweeps -> scored, deduped, mature listings.

Reads the candidate profile (profile.json, produced by profile_from_cv.py) and
replays every raw sweep through scoring, cross-portal dedupe and location scoping.
Writes two artifacts:

  listings.csv   the deliverable: one row per mature listing with its portal URL,
                 ready to be applied to manually. `status`, `notes`, `first_seen`
                 and `last_seen` are a live tracker: user-set statuses survive a
                 re-run, and listings that disappear from the crawl are kept as
                 `gone` instead of being dropped.
  listings.md    the human-readable ranking with the score breakdown per listing.

There is no apply phase: nothing here fills a form or submits anything, and no
cover letters are generated. The URL is handed to the user.

Usage:
    python3 scripts/build_listings.py [--profile profile.json] [--raw raw/]
                                      [--out .] [--today YYYY-MM-DD]

Stdlib only.
"""
import argparse, csv, datetime, json, os, re, unicodedata
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_PROFILE = os.path.join(ROOT, "profile.json")
DEFAULT_RAW = os.path.join(ROOT, "raw")
DEFAULT_OUT = ROOT
TODAY = datetime.date.today()

PLATFORMS = ["jobstreet", "glints", "dealls", "kalibrr", "linkedin"]

# Apply-path preference: lowest cost first, used to pick the winner when the same
# job is advertised on several portals.
PLATFORM_PREF = {"glints": 0, "dealls": 1, "kalibrr": 2, "jobstreet": 3, "linkedin": 4}

# statuses this script computes; anything else was set by the user and is preserved
AUTO_STATUSES = {"to-apply", "backlog", "excluded", "gone"}

# placeholder used when a portal hides the employer; such rows must never be merged
ANON_COMPANY = "(tidak dicantumkan)"

TRACKING_PARAMS = {
    "type", "ref", "origin", "sol", "trk", "trackingid", "sourcetrackingid",
    "traceinfo", "utm_source", "utm_medium", "utm_campaign", "utm_content",
    "utm_term", "utm_referrer", "utm_id", "gclid", "fbclid",
}

SALARY_RE = re.compile(r"([\d]{1,3}(?:[.,]\d{3})+)")
AGE_RE_DAYS = re.compile(r"(\d+)\s*(hari|day|days|d)\b")
AGE_RE_MORE = re.compile(r"lebih dari (\d+) hari")
AGE_RE_WEEKS = re.compile(r"(\d+)\s*(minggu|week|weeks|w)\b")
AGE_RE_MONTHS = re.compile(r"(\d+)\s*(bulan|month|months|mo)\b")
ISO_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")
CLOSING_RE = re.compile(r"segera ditutup|closed|ditutup")

CSV_COLUMNS = [
    "listing_id", "rank", "score", "status", "platform", "company", "title",
    "location", "scope", "seniority", "salary_min", "salary_max", "salary_text",
    "employment_type", "posted_age_days", "also_on", "dupe_cards", "role_score", "location_score",
    "level_score", "salary_score", "freshness_score", "industry_score",
    "score_reasons", "apply_url", "first_seen", "last_seen", "auto_reason", "notes",
]


# --------------------------------------------------------------------------- text

def norm(s):
    """ASCII-fold, lowercase, drop punctuation: the form every keyword match uses."""
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9 ]", " ", s.lower()).strip()


def norm_terms(xs):
    """Normalize lexicon terms, dropping any that fold away to nothing.

    A term like "中文" has no ASCII form; keeping it as "" would make `"" in blob`
    true for every listing, and an empty alternative in a regex matches anything.
    Such terms are not dropped from matching altogether — split_terms() keeps them
    for the raw-text pass, because CJK text never survives normalization.
    """
    return [n for n in (norm(x) for x in (xs or []) if x) if n]


def split_terms(xs):
    """Split lexicon terms into (normalized, raw-only).

    normalized: matched against ASCII-folded text, so "part-time" also catches
    "PART_TIME". raw-only: terms that fold to nothing (e.g. "中文"), matched
    against the raw lowercased text instead.
    """
    normalized, raw_only = [], []
    for x in xs or []:
        if not x:
            continue
        n = norm(x)
        (normalized if n else raw_only).append(n if n else x.lower())
    return normalized, raw_only


# Terms shorter than this are matched at a word start instead of anywhere.
# Plain substring matching let the 3-letter token "erp" hit "int-erp-reter",
# which put interpreter jobs into the EXIM candidate's relevance pass.
WORD_START_BELOW = 5


def build_matcher(terms):
    """Compile terms into (long_terms, short_regex) for fast, safer matching.

    Long terms keep plain substring semantics on purpose: stems must still match
    ("logistic" -> "logistics", "ekspor" -> "ekspornya") and "sales" must still
    catch "wholesale". Short terms are the dangerous ones, so they are anchored at
    a word start, which keeps "pib"/"peb"/"exim" usable without matching the middle
    of unrelated words.
    """
    short = sorted({t for t in terms if len(t) < WORD_START_BELOW}, key=len, reverse=True)
    long_ = [t for t in terms if len(t) >= WORD_START_BELOW]
    rx = re.compile(r"\b(?:" + "|".join(re.escape(t) for t in short) + r")") if short else None
    return long_, rx


def match_any(matcher, *texts):
    """True when any term of the matcher occurs in any of the given texts."""
    long_, rx = matcher
    if any(t in x for t in long_ for x in texts):
        return True
    return bool(rx) and any(rx.search(x) for x in texts)


def count_hits(matcher, text):
    """How many distinct terms of the matcher occur in the text."""
    long_, rx = matcher
    n = sum(1 for t in long_ if t in text)
    if rx:
        n += len(set(rx.findall(text)))
    return n


def term_hits(terms, blob_n, blob_raw, title_n):
    """True when any term of an exclude bucket occurs in the listing text."""
    matcher, raw_only = terms
    return (match_any(matcher, blob_n, title_n)
            or any(k in blob_raw for k in raw_only))


def norm_key(s):
    """Dedupe key for company names: legal-form noise removed."""
    t = norm(s)
    t = re.sub(r"\b(pt|cv|tbk|persero|limited|ltd|inc|indonesia)\b", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def canon_url(url):
    """Stable identity for an apply URL: no fragment, no tracking params, sorted query."""
    parts = urlsplit((url or "").strip())
    if not parts.scheme:
        return (url or "").strip()
    q = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=False)
         if k.lower() not in TRACKING_PARAMS]
    path = parts.path.rstrip("/")
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, urlencode(sorted(q)), ""))


# ------------------------------------------------------------------ profile-driven

def load_profile(path):
    with open(path) as f:
        p = json.load(f)
    if p.get("status") != "confirmed":
        print(f"[!!] profile.json status={p.get('status')!r} — belum 'confirmed'. "
              f"Jalankan: python3 scripts/profile_from_cv.py <cv> --confirm")
    return p


def cfg_from_profile(p):
    """Flatten the profile into the lexicon + thresholds the scorer reads."""
    geo, sal, thr, role = p["geo"], p["salary"], p["thresholds"], p["role"]
    kw = norm_terms
    return {
        "allow_suburbs": kw(geo.get("suburbs")),
        "allow_cities": kw(geo.get("cities")),
        "dki_cities": kw(geo.get("other_cities")),
        "geo_exclude": "|".join(kw(geo.get("exclude_patterns"))),
        "salary_min": sal.get("min") or 0,
        "salary_max": sal.get("max") or 0,
        "salary_ceiling": sal.get("max_reasonable") or (sal.get("max") or 0) * 2,
        "strong": build_matcher(kw(role.get("strong_keywords"))),
        "weak": build_matcher(kw(role.get("weak_keywords"))),
        "salesish": build_matcher(kw(role.get("sales_exclusions"))),
        "level_staff": build_matcher(kw(p["level"].get("staff"))),
        "level_sup": build_matcher(kw(p["level"].get("supervisor"))),
        "level_mgr": build_matcher(kw(p["level"].get("manager"))),
        "industry_hints": build_matcher(kw(p.get("industry_hints"))),
        "exclude_terms": {k: (build_matcher(n), r) for k, (n, r) in
                          ((k, split_terms(v)) for k, v in (p.get("exclude_terms") or {}).items())},
        "min_role": thr.get("min_role_score", 15),
        "top_n": thr.get("top_n", 40),
        "fresh_good": thr.get("fresh_days_good", 14),
        "fresh_ok": thr.get("fresh_days_ok", 30),
        "max_exp": thr.get("max_required_experience", 5),
    }


# ------------------------------------------------------------------------ parsing

def parse_salary(text, lo=None, hi=None):
    if isinstance(lo, (int, float)) and isinstance(hi, (int, float)) and lo and hi:
        return float(lo), float(hi)
    nums = []
    for m in SALARY_RE.finditer(text or ""):
        v = int(m.group(1).replace(".", "").replace(",", ""))
        if 1_000_000 <= v <= 200_000_000:
            nums.append(v)
    if len(nums) >= 2:
        return float(min(nums)), float(max(nums))
    if len(nums) == 1:
        return float(nums[0]), float(nums[0])
    return None


def parse_age(text, days=None):
    """Posting age in days. Numeric fields win; multilingual relative text is fallback.

    Deliberately does not match minute/hour phrases: some portals expose recruiter
    activity ("Rekrutrer terakhir aktif 20 minutes ago") in the same field, and
    reading that as a fresh posting would inflate the freshness score.
    """
    if isinstance(days, (int, float)) and days >= 0:
        return int(days)
    t = (text or "").lower()
    for rx, mult in ((AGE_RE_MORE, None), (AGE_RE_DAYS, 1), (AGE_RE_WEEKS, 7), (AGE_RE_MONTHS, 30)):
        m = rx.search(t)
        if not m:
            continue
        if mult is None:
            return int(m.group(1)) + 1
        return int(m.group(1)) * mult
    m = ISO_RE.search(t)
    if m:
        y, mo, dd = map(int, m.groups())
        return max(0, (TODAY - datetime.date(y, mo, dd)).days)
    return None


def card_detail(c):
    """Description-ish blob plus the structured hints a portal may expose."""
    parts = [
        c.get("title") or "", c.get("company") or "", c.get("text") or "",
        c.get("detailedText") or "", c.get("description") or "",
        c.get("qualifications") or "", " ".join(c.get("skills") or []),
        c.get("industry") or "", c.get("category") or "", c.get("function") or "",
        c.get("jobSource") or "", c.get("source") or "",
    ]
    return " ".join(str(x) for x in parts).lower()


def employment_type(c):
    vals = []
    for k in ("employmentType", "job_type", "workTypes", "workplaceType", "work_arrangement", "type", "tenure"):
        v = c.get(k)
        if isinstance(v, (list, tuple)):
            vals += [str(x) for x in v if x]
        elif v:
            vals.append(str(v))
    out = []
    for v in vals:
        if v not in out:
            out.append(v)
    return " / ".join(out[:3])


def load_source(name, raw_dir):
    path = os.path.join(raw_dir, f"{name}.json")
    if not os.path.exists(path):
        return []
    with open(path) as f:
        d = json.load(f)
    rows = []
    if isinstance(d, list):
        for page in d:
            if "cards" not in page:
                continue
            for c in page.get("cards") or []:
                c = dict(c)
                c.setdefault("page_loc", page.get("loc") or "")
                c.setdefault("page_kw", page.get("kw") or "")
                c.setdefault("page_error", page.get("error") or "")
                rows.append(c)
    return rows


# ------------------------------------------------------------------------ scoring

def score_listing(c, platform, cfg):
    title = (c.get("title") or "").strip()
    url = (c.get("url") or "").strip()
    if not title or not url:
        return None
    blob_raw = card_detail(c)
    blob = norm(blob_raw)
    t = norm(title)
    loc_raw = (c.get("loc") or c.get("page_loc") or "").strip()
    loc = norm(loc_raw)
    reasons = []

    strong_title = match_any(cfg["strong"], t)
    weak_title = match_any(cfg["weak"], t)
    strong_any = match_any(cfg["strong"], blob)
    if strong_title:
        role = 30; reasons.append("peran: keyword EXIM di judul")
    elif weak_title and strong_any:
        role = 22; reasons.append("peran: judul logistik/admin + deskripsi EXIM")
    elif weak_title:
        role = 15; reasons.append("peran: logistik/admin (tanpa istilah EXIM)")
    elif strong_any:
        role = 10; reasons.append("peran: EXIM hanya di deskripsi")
    else:
        role = 0; reasons.append("peran: tidak ada kecocokan EXIM")
    if role > 0 and match_any(cfg["salesish"], t):
        role = min(role, 10); reasons.append("peran: fungsi sales/marketing, bukan dokumentasi EXIM")
    if role < cfg["min_role"]:
        reasons.append(f"peran: di bawah ambang relevansi ({cfg['min_role']})")

    if any(s in loc for s in cfg["allow_suburbs"]):
        location = 25; reasons.append(f"lokasi: {loc_raw or '?'} (allowlist kecamatan)")
    elif any(ci in loc for ci in cfg["allow_cities"]):
        location = 25; reasons.append(f"lokasi: {loc_raw} (kota allowlist)")
    elif any(ci in loc for ci in cfg["dki_cities"]):
        location = 10; reasons.append(f"lokasi: {loc_raw} (DKI di luar allowlist)")
    else:
        location = 0; reasons.append(f"lokasi: {loc_raw or '?'} (luar cakupan)")

    if match_any(cfg["level_mgr"], t):
        level, level_kind = 0, "manager"; reasons.append("level: manager/head")
    elif match_any(cfg["level_sup"], t):
        level, level_kind = 10, "supervisor"; reasons.append("level: supervisor/asst manager")
    elif match_any(cfg["level_staff"], t):
        level, level_kind = 15, "staff"; reasons.append("level: staff/officer/specialist")
    else:
        level, level_kind = 10, ""; reasons.append("level: tidak eksplisit, asumsi staff")

    salary = parse_salary(c.get("salary") or c.get("salaryRange") or c.get("salary_text"),
                          c.get("salary_min"), c.get("salary_max"))
    if salary is None:
        salary_score = 10; reasons.append("gaji: tidak dicantumkan")
    else:
        lo, hi = salary
        jt = lambda v: v / 1e6
        if hi < cfg["salary_min"]:
            salary_score = 3; reasons.append(f"gaji: {jt(lo):.0f}-{jt(hi):.0f} jt di bawah target")
        elif lo > cfg["salary_ceiling"]:
            salary_score = 5; reasons.append(f"gaji: {jt(lo):.0f}-{jt(hi):.0f} jt jauh di atas target")
        else:
            salary_score = 10
            reasons.append(f"gaji: {jt(lo):.0f}-{jt(hi):.0f} jt (overlap {jt(cfg['salary_min']):.0f}-{jt(cfg['salary_max']):.0f} jt)")

    age = parse_age(c.get("date") or c.get("postedAt") or c.get("posted_at"),
                    c.get("posted_age_days") if c.get("posted_age_days") is not None else c.get("postedAgeDays"))
    if age is None:
        fresh = 6; reasons.append("kesegaran: tanggal tidak terbaca")
    elif age <= cfg["fresh_good"]:
        fresh = 10; reasons.append(f"kesegaran: {age} hari")
    elif age <= cfg["fresh_ok"]:
        fresh = 6; reasons.append(f"kesegaran: {age} hari")
    else:
        fresh = 2; reasons.append(f"kesegaran: {age} hari")

    ind = count_hits(cfg["industry_hints"], blob)
    industry = 10 if ind >= 2 else 4
    reasons.append("industri: logistik/EXIM/trading" if ind >= 2 else "industri: tidak spesifik logistik")

    score = role + location + level + salary_score + fresh + industry

    excluded = []
    for label, terms in cfg["exclude_terms"].items():
        if term_hits(terms, blob, blob_raw, t):
            excluded.append(f"{label} disyaratkan")
    exp_min = c.get("exp_min") if c.get("exp_min") is not None else c.get("minYearsOfExperience")
    if isinstance(exp_min, (int, float)) and exp_min > cfg["max_exp"]:
        excluded.append(f"butuh pengalaman {exp_min:g}+ tahun")
    closure = f"{c.get('date') or ''} {c.get('text') or ''} {c.get('detailedText') or ''}"
    if CLOSING_RE.search(closure.lower()):
        excluded.append("lowongan ditandai segera ditutup/closed")
    if location == 0 and score < 70:
        excluded.append("lokasi di luar allowlist dan skor <70")
    if cfg["geo_exclude"]:
        if re.search(cfg["geo_exclude"], loc):
            excluded.append(f"lokasi di luar cakupan ({loc_raw})")
        elif re.search(cfg["geo_exclude"], norm(c.get("company") or "")):
            excluded.append(f"nama perusahaan/area menyebut lokasi di luar cakupan ({c.get('company')})")

    return {
        "platform": platform,
        "title": title,
        "company": (c.get("company") or "").strip() or ANON_COMPANY,
        "location": loc_raw,
        "salary_text": (c.get("salary") or c.get("salaryRange") or "").strip(),
        "salary": salary,
        "age": age,
        "url": url,
        "canon": canon_url(url),
        "listing_id": f"{platform}:{c.get('id')}" if c.get("id") else f"{platform}:{canon_url(url)}",
        "employment_type": employment_type(c),
        "seniority": level_kind,
        "score": score,
        "role_score": role,
        "location_score": location,
        "level_score": level,
        "salary_score": salary_score,
        "freshness_score": fresh,
        "industry_score": industry,
        "reasons": reasons,
        "excluded": excluded,
    }


def build(profile, raw_dir):
    cfg = cfg_from_profile(profile)
    listings = []
    for plat in PLATFORMS:
        for c in load_source(plat, raw_dir):
            rec = score_listing(c, plat, cfg)
            if rec:
                listings.append(rec)

    # Dedupe across portals: keep the cheapest apply path, record the alternates.
    # Postings with no company name must never merge with each other: they are
    # distinct jobs that happen to share a title, and collapsing them silently
    # drops real listings. They are keyed by their own identity instead.
    groups = {}
    for r in listings:
        key = ((ANON_COMPANY, r["listing_id"]) if r["company"] == ANON_COMPANY
               else (norm_key(r["company"]), norm_key(r["title"])))
        groups.setdefault(key, []).append(r)
    deduped = []
    for rows in groups.values():
        rows.sort(key=lambda r: (PLATFORM_PREF.get(r["platform"], 9), -r["score"]))
        keep = rows[0]
        # also_on answers "which other portal can I apply through". dupe_cards is a
        # diagnostic: the same job is returned by several keyword queries, so a high
        # count means query overlap, not several distinct ads.
        keep["also_on"] = ", ".join(sorted({r["platform"] for r in rows[1:]
                                            if r["platform"] != keep["platform"]}))
        keep["dupe_cards"] = len(rows)
        deduped.append(keep)
    deduped.sort(key=lambda r: (-r["score"], r["company"]))
    return cfg, deduped


def classify(rows, cfg):
    for r in rows:
        r["scope"] = "allowlist" if r["location_score"] == 25 else (
            "jakarta-lain" if r["location_score"] == 10 else "luar-dki")
    relevant = [r for r in rows if not r["excluded"] and r["role_score"] >= cfg["min_role"]]
    buckets = {
        "to-apply": [r for r in relevant if r["scope"] == "allowlist"],
        "jakarta-other": [r for r in relevant if r["scope"] == "jakarta-lain"],
        "luar-dki": [r for r in relevant if r["scope"] == "luar-dki"],
        "offrole": [r for r in rows if not r["excluded"] and r["role_score"] < cfg["min_role"]],
        "excluded": [r for r in rows if r["excluded"]],
    }
    for k in buckets:
        buckets[k].sort(key=lambda r: (-r["score"], r["company"]))
    buckets["to-apply"], buckets["to-apply-rest"] = (
        buckets["to-apply"][:cfg["top_n"]], buckets["to-apply"][cfg["top_n"]:])
    return buckets


# ------------------------------------------------------------------- live tracker

def load_previous(path):
    if not os.path.exists(path):
        return {}
    prev = {}
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            key = canon_url(row.get("apply_url") or "") or row.get("listing_id") or ""
            if key:
                prev[key] = row
    return prev


def new_row(r, status, rank, today, prev):
    """Merge one scored listing with whatever the user recorded for it last run."""
    canon = r["canon"] or r["listing_id"]
    old = prev.get(canon) or prev.get(r["listing_id"]) or {}
    user_status = old.get("status") if old.get("status") and old["status"] not in AUTO_STATUSES else None
    return {
        "listing_id": r["listing_id"],
        "rank": rank,
        "score": r["score"],
        "status": user_status or status,
        "platform": r["platform"],
        "company": r["company"],
        "title": r["title"],
        "location": r["location"],
        "scope": r["scope"],
        "seniority": r["seniority"],
        "salary_min": int(r["salary"][0]) if r["salary"] else "",
        "salary_max": int(r["salary"][1]) if r["salary"] else "",
        "salary_text": r["salary_text"],
        "employment_type": r["employment_type"],
        "posted_age_days": r["age"] if r["age"] is not None else "",
        "also_on": r.get("also_on", ""),
        "dupe_cards": r.get("dupe_cards", 1),
        "role_score": r["role_score"],
        "location_score": r["location_score"],
        "level_score": r["level_score"],
        "salary_score": r["salary_score"],
        "freshness_score": r["freshness_score"],
        "industry_score": r["industry_score"],
        "score_reasons": "; ".join(r["reasons"]),
        "apply_url": r["url"],
        "first_seen": old.get("first_seen") or today,
        "last_seen": today,
        "auto_reason": "",
        "notes": old.get("notes") or "",
    }


def write_csv(path, buckets, today):
    prev = load_previous(path)
    rows, matched = [], set()
    for i, r in enumerate(buckets["to-apply"], 1):
        rows.append(new_row(r, "to-apply", i, today, prev))
        matched.add(r["canon"] or r["listing_id"])
    for key, status in (("to-apply-rest", "backlog"), ("jakarta-other", "backlog"),
                        ("luar-dki", "backlog"), ("offrole", "backlog"), ("excluded", "excluded")):
        reason = {
            "to-apply-rest": "di luar top-N pass pertama",
            "jakarta-other": "relevan tapi lokasi di luar allowlist (DKI lain)",
            "luar-dki": "relevan tapi lokasi di luar DKI",
            "offrole": "peran di bawah ambang relevansi",
            "excluded": "",
        }[key]
        for r in buckets[key]:
            row = new_row(r, status, "", today, prev)
            # auto_reason is regenerated on every run; notes is never script-owned.
            row["auto_reason"] = "; ".join(r["excluded"]) if status == "excluded" else reason
            rows.append(row)
            matched.add(r["canon"] or r["listing_id"])

    # Listings that were tracked before but did not come back in this crawl are kept,
    # never silently dropped: a user who applied to one of them must not lose the row.
    carried = 0
    for key, old in prev.items():
        if key in matched:
            continue
        row = {c: old.get(c, "") for c in CSV_COLUMNS}
        row["auto_reason"] = "sudah tidak muncul di crawl terakhir"
        row["rank"] = ""          # a listing that is gone must not claim a current rank
        if row.get("status") in AUTO_STATUSES:
            row["status"] = "gone"
        rows.append(row)
        carried += 1

    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        w.writeheader()
        w.writerows(rows)
    return len(rows), carried


# ------------------------------------------------------------------- human report

def write_report(path, buckets, cfg, today, total_unique, carried):
    default = [r for r in buckets["to-apply"]]
    lines = [
        "# Daftar Lokasi Kerja — listing matang + URL lamaran",
        "",
        f"Digenerate: {today} · sumber: {', '.join(PLATFORMS)} (headless, publik).",
        f"Total unik setelah dedupe: **{total_unique}** · siap dilamar: **{len(buckets['to-apply'])}** "
        f"· backlog relevan: **{len(buckets['to-apply-rest']) + len(buckets['jakarta-other']) + len(buckets['luar-dki'])}** "
        f"· dikecualikan: **{len(buckets['excluded'])}**.",
        "",
        "## Cara pakai",
        "",
        "- **Deliverable ada di `listings.csv`.** Kolom `apply_url` adalah portal lamaran; sisanya data listing matang. Tidak ada proses apply di sistem ini — Anda yang melamar manual.",
        "- File ini laporan urutan skor. Untuk bekerja, pakai CSV-nya.",
        "- Kolom `status`, `notes`, `first_seen`, `last_seen` adalah tracker hidup Anda. Script hanya mengelola "
        "`to-apply` / `backlog` / `excluded` / `gone`; status lain (mis. `applied`, `interview`) milik Anda dan "
        "**dipertahankan** saat script dijalankan ulang.",
        "- `auto_reason` diisi ulang script setiap kali dijalankan (alasan pengecualian atau alasan backlog). "
        "`notes` tidak pernah disentuh script — itu milik Anda.",
        "- Baris yang sudah Anda tandai tapi tidak muncul lagi di crawl terakhir tetap disimpan: status dipertahankan, "
        "`rank` dikosongkan, dan `auto_reason` menjelaskan alasannya. Riwayat lamaran tidak hilang.",
        "- `also_on` menandai lowongan yang sama tampil juga di portal lain — dedupe sudah memilih jalur apply terpendek. "
        "`dupe_cards` adalah diagnostik: satu lowongan bisa muncul di beberapa query keyword, jadi angka besar berarti "
        "tumpang tindih query, bukan beberapa iklan berbeda.",
        "",
        "## Pipeline",
        "",
        "Semua skrip stdlib-only. Prasyarat dicek oleh `bash scripts/env_check.sh` "
        "(python3 >= 3.10, google-chrome, node, pdftotext).",
        "",
        "1. **Profil** — taruh CV di `inbox/`, lalu turunkan profil:",
        "   `python3 scripts/profile_from_cv.py inbox/<cv>.pdf`",
        "   Skrip mencetak checklist field yang tidak bisa datang dari CV (gaji, area, exclusion). "
        "Isi di `profile.json`, lalu konfirmasi: `python3 scripts/profile_from_cv.py inbox/<cv>.pdf --confirm`.",
        "   Lihat query yang akan dijalankan: `python3 scripts/profile_from_cv.py --print-queries glints`.",
        "   Opsional — CV versi ATS: `bash scripts/build_cv.sh` merender `cv/CV_Yunanda_Lesta_S_2026.pdf` "
        "dari master HTML (2 halaman, keyword ATS lengkap, satu entri `Present`). Pakai CV itu sebagai "
        "argumen `profile_from_cv.py` bila ingin istilah yang tidak ada di CV asli ikut masuk profil. "
        "Aturan ATS dan temuannya ada di `cv-analysis.md`.",
        "2. **Sweep** — tiap portal ke `raw/<platform>.json`, lewat driver bersama + adapter per portal. "
        "Adapter yang tersedia: " + ", ".join(PLATFORMS) + ".",
        "   ```js",
        "   const q = JSON.parse(read(\"/tmp/q.json\"));   // dari profile_lib.queries_for(profile, 'glints')",
        "   const driver  = read(\"job-apply/scripts/sweep.js\");",
        "   const adapter = read(\"job-apply/scripts/adapters/glints.js\");",
        "   await tab.run(adapter + \"\\n\" + driver + \"\\nreturn await sweep(\" +",
        "     JSON.stringify({platform: \"glints\", queries: q, outpath: \"job-apply/raw/glints.json\"}) + \");\",",
        "     {timeout: 900});",
        "   ```",
        "   Ekspor query profil ke `/tmp/q.json`:",
        "   `python3 -c \"import sys,json; sys.path.insert(0,'scripts'); import profile_lib as pl; "
        "json.dump(pl.queries_for(pl.load('profile.json'),'glints'), open('/tmp/q.json','w'))\"`",
        "   Tambahkan `dryRun: true` untuk hanya mencetak URL tanpa crawl. `retries`/`readyMs`/`delayMs` "
        "bisa di-override di objek config.",
        "3. **Listing matang** — `python3 scripts/build_listings.py` (opsi `--profile`, `--raw`, `--out`, `--today`). "
        "Menulis `listings.csv` (deliverable + tracker hidup) dan `listings.md` (laporan urutan skor).",
        "4. **Lamaran dilakukan manual oleh Anda** lewat kolom `apply_url`. Sistem tidak mengisi form, "
        "tidak mengirim apa pun, dan tidak membuat surat lamaran.",
        "",
        "Sesi login platform (bila portal memintanya): `bash scripts/chrome.sh <platform> <port> [url]` "
        "menyimpan user-data-dir di `profile/<platform>/`, lalu di-attach lewat CDP.",
        "",
        "Uji regresi pipeline (8 kasus, stdlib, tanpa jaringan): `python3 scripts/test_pipeline.py`. "
        "Tiap kasus memaku satu bug yang pernah terjadi — term tak-termatchable, requirement non-ASCII, "
        "`PART_TIME`, token pendek di tengah kata, dedupe posting tanpa nama perusahaan, jalur apply "
        "terpendek, dan kontrak tracker (status/notes bertahan, baris hilang tidak dibuang).",
        "",
        "## Definisi cakupan lokasi",
        "",
        f"- **allowlist**: {', '.join(cfg['allow_suburbs']) or '(kosong)'} — plus kota {', '.join(cfg['allow_cities']) or '(kosong)'}.",
        "- Portal yang hanya mengekspos kota (bukan kecamatan) dinilai di level kota; kecamatan dipakai bila tersedia.",
        "",
        f"## Skor tertinggi ({len(default)} siap dilamar, urut turun)",
        "",
        "| # | Skor | Platform | Perusahaan | Posisi | Lokasi | Gaji | Umur | URL |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(default, 1):
        age = f"{r['age']} hari" if r["age"] is not None else "?"
        gaji = r["salary_text"] or "-"
        lines.append(f"| {i} | {r['score']} | {r['platform']} | {r['company']} | {r['title']} | "
                     f"{r['location']} | {gaji} | {age} | {r['url']} |")
    lines += ["", "## Rincian skor", ""]
    for i, r in enumerate(default, 1):
        lines.append(f"### {i}. {r['title']} — {r['company']} ({r['score']})")
        lines.append(f"- Platform: {r['platform']}" + (f" · juga di: {r['also_on']}" if r.get("also_on") else ""))
        lines.append(f"- Lokasi: {r['location'] or 'tidak dicantumkan'} · Gaji: {r['salary_text'] or 'tidak dicantumkan'}"
                     f" · Umur: {r['age'] if r['age'] is not None else '?'} hari")
        lines.append(f"- URL: {r['url']}")
        lines.append("- Skor: " + " · ".join(r["reasons"]))
        if r.get("dupe_cards", 1) > 1:
            extra = f" · juga di portal: {r['also_on']}" if r.get("also_on") else ""
            lines.append(f"- Dedupe: {r['dupe_cards']} kartu hasil crawl digabung ke baris ini "
                         f"(satu lowongan muncul di beberapa query){extra}")
        lines.append("")

    for title, key, cap, note in (
        ("Relevan tapi di luar allowlist lokasi — backlog", "jakarta-other", 80,
         "Relevan secara peran, lokasi di luar definisi operasional allowlist."),
        ("Relevan tapi di luar DKI — backlog", "luar-dki", 60,
         f"Di luar DKI; hanya backlog. Total: {len(buckets['luar-dki'])}."),
        ("Tidak relevan untuk kandidat (peran di bawah ambang) — backlog", "offrole", 120,
         f"Judul/deskripsi bukan fungsi dokumentasi & administrasi EXIM. Total: {len(buckets['offrole'])}."),
    ):
        lines += ["", f"## {title}", "", note, "",
                  "| Perusahaan | Posisi | Lokasi | Skor | URL |", "|---|---|---|---|---|"]
        for r in buckets[key][:cap]:
            lines.append(f"| {r['company']} | {r['title']} | {r['location']} | {r['score']} | {r['url']} |")
    lines += ["", "## Dikecualikan otomatis (tidak dilamar)", "",
              "| Perusahaan | Posisi | Lokasi | Skor | Alasan | URL |", "|---|---|---|---|---|---|"]
    for r in buckets["excluded"]:
        lines.append(f"| {r['company']} | {r['title']} | {r['location']} | {r['score']} | "
                     f"{'; '.join(r['excluded'])} | {r['url']} |")
    if carried:
        lines += ["", f"_(plus {carried} baris lama yang tidak muncul lagi di crawl terakhir, dipertahankan di CSV.)_"]
    with open(path, "w") as f:
        f.write("\n".join(lines) + "\n")


def main():
    global TODAY
    ap = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    ap.add_argument("--profile", default=DEFAULT_PROFILE)
    ap.add_argument("--raw", default=DEFAULT_RAW, help="directory holding <platform>.json sweeps")
    ap.add_argument("--out", default=DEFAULT_OUT, help="output directory for listings.csv + listings.md")
    ap.add_argument("--today", default=None, help="reference date for freshness scoring (YYYY-MM-DD)")
    args = ap.parse_args()
    if args.today:
        TODAY = datetime.date.fromisoformat(args.today)

    profile = load_profile(args.profile)
    os.makedirs(args.out, exist_ok=True)
    cfg, rows = build(profile, args.raw)
    buckets = classify(rows, cfg)
    today = TODAY.isoformat()
    csv_path = os.path.join(args.out, "listings.csv")
    total, carried = write_csv(csv_path, buckets, today)
    write_report(os.path.join(args.out, "listings.md"), buckets, cfg, today, len(rows), carried)
    print(json.dumps({
        "total_unique": len(rows),
        "to_apply": len(buckets["to-apply"]),
        "backlog_allowlist": len(buckets["to-apply-rest"]),
        "backlog_jakarta_other": len(buckets["jakarta-other"]),
        "backlog_luar_dki": len(buckets["luar-dki"]),
        "offrole": len(buckets["offrole"]),
        "excluded": len(buckets["excluded"]),
        "csv_rows": total,
        "carried_previous_rows": carried,
        "by_platform": {p: sum(1 for r in rows if r["platform"] == p) for p in PLATFORMS},
    }, indent=1))


if __name__ == "__main__":
    main()
