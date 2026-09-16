#!/usr/bin/env python3
"""profile_lib.py -- shared profile layer for the job-apply pipeline (stdlib only).

Phase 1 of the pipeline is: upload CV -> profile.json -> crawl queries -> scored
listings.  This module owns everything both ends of that pipeline need:

  * DEFAULT_LEXICON  -- verbatim migration of the module-level constants that
    used to live in scripts/build_listings.py (geo allowlists, role/seniority
    keywords, industry hints, exclusion terms) plus the `offscope` location
    regex and the salary band numbers.  Nothing was dropped.
  * MARKET_QUERIES   -- the 14 keywords the previous sweeps proved productive.
  * PLATFORM_LOCATIONS -- per-platform crawl locations (with GeoIDs where the
    platform supports them; Dealls does not).
  * queries_for()    -- expands profile["queries"] into the flat query list the
    sweep driver (scripts/sweep.js) consumes.
  * load()/save()/validate() -- profile JSON I/O and the confirmation gate.
  * cv_text()        -- PDF (pdftotext -layout), DOCX (zipfile), TXT/MD.

No value in a profile is ever invented: every derived leaf carries
{"value", "source", "evidence"} and `evidence` is the literal substring of the
source document that produced the value.
"""
from __future__ import annotations

import datetime
import hashlib
import html
import json
import os
import re
import subprocess
import unicodedata
import zipfile

# ---------------------------------------------------------------------------
# 1. Lexicon -- migrated verbatim from scripts/build_listings.py
# ---------------------------------------------------------------------------
DEFAULT_LEXICON = {
    "allowlist_suburbs": [
        "cawang", "kramat jati", "tebet", "pancoran", "kalibata", "setiabudi", "kuningan",
        "mampang", "pasar minggu", "kebayoran", "jatinegara", "matraman", "rawamangun",
        "pasar rebo", "ciracas", "pesanggrahan", "cilandak", "gatot subroto", "casablanca",
        "duren tiga", "menteng dalam", "pela muda", "karet", "sudirman", "tb simatupang",
        "simprug", "cililitan", "cawang baru", "kramatjati",
    ],
    "allowlist_cities": ["jakarta selatan", "jakarta timur", "south jakarta", "east jakarta"],
    "dki_cities": [
        "jakarta pusat", "jakarta barat", "jakarta utara", "jakarta raya", "jakarta, dki", "dki jakarta", "jakarta",
        "central jakarta", "west jakarta", "north jakarta", "greater jakarta",
    ],
    "non_doc_roles": [
        "sales", "marketing", "business development", "account executive", "telesales", "telemarketing",
        "relationship manager", "collection", "driver", "kurir", "courier", "security", "cs ", "customer service supervisor",
    ],
    "salesish": ["sales", "marketing", "business development", "account executive", "telesales", "telemarketing"],

    "role_strong": [
        "export", "import", "exim", "ekspor", "impor", "customs", "kepabeanan", "ppjk", "freight",
        "forwarding", "pib", "peb", "clearing", "clearance", "shipping", "ekspedisi", "emkl",
    ],
    "role_weak": [
        "logistic", "logistik", "supply chain", "document", "administrasi", "administration",
        "warehouse", "gudang", "operational", "operasional", "staff admin", "administration staff",
        "trucking", "trading", "purchasing", "procurement", "finance administrasi",
    ],
    "level_staff": ["staff", "officer", "specialist", "executive", "admin", "administrator", "assistant", "asisten", "operator"],
    "level_sup": ["supervisor", "spv", "asst manager", "assistant manager", "team leader", "leader", "koordinator", "coordinator"],
    "level_mgr": ["manager", "head", "chief", "direktur", "director", "gm "],
    "industry_hint": [
        "logistik", "logistic", "freight", "forwarding", "ekspedisi", "cargo", "shipping", "trading",
        "internasional", "international", "transport", "trans", "ekspor", "impor", "import", "export",
        "distribution", "distribusi", "supply chain", "warehouse", "gudang", "maritim", "pelayaran",
        "customs", "kepabeanan", "jasa", "manufaktur", "industri", "trading", "niaga",
    ],
    "exclude_terms": {
        "mandarin": ["mandarin", "chinese language", "bahasa mandarin", "\u4e2d\u6587", "hsk"],
        "internship": ["internship", "magang", "ojt", "praktek kerja", "prakerin"],
        "part-time": ["part time", "part-time", "freelance", "paruh waktu", "harian lepas"],
    },
    # build_listings.py:238 -- locations/companies outside the commute area.
    "offscope_pattern": r"cakung|cikarang|karawang|bekasi|tangerang|serang|cilegon|bogor|depok|pulogadung",
    # build_listings.py salary scoring band: hi < 7jt -> low, lo > 12jt -> far above,
    # 7-9jt is the "overlap" window the candidate is actually targeting.
    "salary_band": {"min": 7_000_000, "max": 9_000_000, "max_reasonable": 12_000_000},
}

# build_listings.py freshness scoring: <=14 days scores best, <=30 days still ok.
DEFAULT_THRESHOLDS = {
    "min_role_score": 15,
    "top_n": 40,
    "fresh_days_good": 14,
    "fresh_days_ok": 30,
    "max_required_experience": 5,
}

# ---------------------------------------------------------------------------
# 2. Proven market queries + per-platform locations
# ---------------------------------------------------------------------------
# The 14 keywords the previous multi-platform sweep proved productive.
MARKET_QUERIES = [
    "export import",
    "exim",
    "ekspor impor",
    "shipping officer",
    "staff export import",
    "freight forwarding",
    "logistics staff",
    "ppjk",
    "customs clearance",
    "kepabeanan",
    "operasional impor",
    "document export",
    "administrasi ekspor",
    "supply chain staff",
]

_JKT_SELATAN = {"name": "Jakarta Selatan", "id": "078b37b2-e791-4739-958e-c29192e5df3e"}
_JKT_TIMUR = {"name": "Jakarta Timur", "id": "3d6ac5e8-f12d-40cd-823d-44597402ea3b"}
_JKT = {"name": "Jakarta", "id": "78d63064-78a1-4577-8516-036a6c5e903e"}

PLATFORM_LOCATIONS = {
    "glints": [dict(_JKT_SELATAN), dict(_JKT_TIMUR), dict(_JKT)],
    "linkedin": [dict(_JKT_SELATAN), dict(_JKT_TIMUR), dict(_JKT)],
    "jobstreet": ["Jakarta Selatan", "Jakarta Timur"],
    "kalibrr": ["Indonesia", "Jakarta"],
    # Documented limitation: the Dealls explore URL takes no location parameter,
    # so there is nothing to expand over.  "Nasional" is recorded for reporting
    # only -- it is never sent as a location filter.
    "dealls": ["Nasional"],
}

PLATFORM_NOTES = {
    "dealls": (
        "URL explore Dealls tidak menerima parameter lokasi; PLATFORM_LOCATIONS['dealls'] "
        "hanya untuk pelaporan dan profile.queries.dealls.location_filter_supported = false."
    ),
}

# LinkedIn expands over these Recency/Time filters; no other platform does.
LINKEDIN_TIME_RANGES = ["r604800", "r2592000"]

# ---------------------------------------------------------------------------
# 3. ATS / EXIM term vocabulary used to read the CV
# ---------------------------------------------------------------------------
# canonical display value -> regexes that prove the term is literally in the CV.
ATS_TERMS = {
    "PIB": [r"\bPIB\b"],
    "PEB": [r"\bPEB\b"],
    "PPJK": [r"\bPPJK\b"],
    "HS Code": [r"\bHS\s?Code\b"],
    "Customs Clearance": [r"customs clearance", r"\(C/C\)"],
    "Kepabeanan": [r"\bkepabeanan\b"],
    "Ekspedisi": [r"\bekspedisi\b"],
    "EMKL": [r"\bEMKL\b"],
    "Bill of Lading": [r"\bBills? of Lading\b", r"\(BLs?\)"],
    "Delivery Order": [r"\bDelivery Order\b", r"\(DO\)"],
    "Statement of Account": [r"\bStatement of Account\b", r"\(SOA\)"],
    "Freight Forwarding": [r"freight forwarding"],
    "Export Import": [r"export[-\s]import", r"ekspor[-\s]impor"],
    "Supply Chain": [r"\bsupply chain\b"],
    "Warehouse": [r"\bwarehouse\b", r"\bgudang\b"],
    "Trucking": [r"\btrucking\b"],
    "Purchasing": [r"\bpurchasing\b"],
    "Procurement": [r"\bprocurement\b"],
}

# Tool / system / platform names.  These are CV evidence of *tools*, deliberately
# NOT role vocabulary: role matching runs over the whole listing blob, so
# promoting "SAP" or "ERP" to a scoring keyword makes finance/IT ads score as
# EXIM documentation roles ("SAP PP Senior Consultant", "IT Business Analyst").
# They are recorded in role.tool_terms for traceability only.
TOOL_TERMS = {
    "SAP": [r"\bSAP\b"],
    "ERP": [r"\bERP\b"],
    "Infor Nexus": [r"\bInfor Nexus\b"],
    "e-SPS": [r"\be-SPS\b"],
    "Accurate System": [r"\bAccurate\b"],
    "Microsoft Excel": [r"\bMicrosoft Excel\b", r"\bVLOOKUP\b"],
}

LANGUAGES = ["Bahasa Indonesia", "Indonesian", "English", "Mandarin", "Japanese", "Korean", "Arabic"]

# ---------------------------------------------------------------------------
# 4. Small shared helpers
# ---------------------------------------------------------------------------

def norm(s):
    """Lowercase, ASCII-fold, punctuation -> spaces (same normalisation the
    scoring stage used)."""
    s = unicodedata.normalize("NFKD", (s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9 ]", " ", s.lower()).strip()


def dedup_ci(items):
    """Case-insensitive dedup that keeps the first spelling and order."""
    out, seen = [], set()
    for it in items or []:
        k = norm(it)
        if k and k not in seen:
            seen.add(k)
            out.append(it)
    return out


def iso_now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def evidence_line(text, needle):
    """The literal (stripped) line of `text` that contains `needle`."""
    for line in (text or "").splitlines():
        if needle in line:
            return line.strip()
    return ""


def leaf(value=None, source="user", evidence=None):
    return {"value": value, "source": source, "evidence": evidence}


# ---------------------------------------------------------------------------
# 5. CV text extraction
# ---------------------------------------------------------------------------

def cv_text(path):
    """Extract plain text from a CV.

    .pdf  -> pdftotext -layout (subprocess)
    .docx -> zipfile + word/document.xml tag stripping (paragraph tags become
             newlines, remaining tags are stripped)
    .txt / .md -> read directly
    """
    p = os.path.abspath(path)
    if not os.path.exists(p):
        raise FileNotFoundError(f"CV tidak ditemukan: {p}")
    ext = os.path.splitext(p)[1].lower()
    if ext == ".pdf":
        try:
            proc = subprocess.run(["pdftotext", "-layout", p, "-"],
                                  capture_output=True, text=True)
        except FileNotFoundError as exc:
            raise RuntimeError("pdftotext tidak terpasang; tidak bisa membaca PDF") from exc
        if proc.returncode != 0:
            raise RuntimeError(f"pdftotext gagal (exit {proc.returncode}): {proc.stderr.strip()}")
        text = proc.stdout
    elif ext == ".docx":
        try:
            with zipfile.ZipFile(p) as z:
                xml = z.read("word/document.xml").decode("utf-8", "replace")
        except (zipfile.BadZipFile, KeyError) as exc:
            raise RuntimeError(f"DOCX tidak terbaca ({ext}): {exc}") from exc
        xml = xml.replace("</w:p>", "\n").replace("<w:br/>", "\n").replace("<w:tab/>", "\t")
        text = html.unescape(re.sub(r"<[^>]+>", "", xml))
    elif ext in (".txt", ".md"):
        with open(p, encoding="utf-8", errors="replace") as f:
            text = f.read()
    else:
        raise ValueError(
            f"tipe CV tidak didukung: {ext or '(tanpa ekstensi)'} -- pakai .pdf, .docx, .txt, atau .md"
        )
    return text.replace("\xa0", " ").replace("\r\n", "\n")


def cv_pages(path):
    """Page count for a PDF (form feeds in the pdftotext output); 1 otherwise."""
    if os.path.splitext(path)[1].lower() != ".pdf":
        return 1
    text = cv_text(path)
    return max(1, len([chunk for chunk in text.split("\f") if chunk.strip()]))


# ---------------------------------------------------------------------------
# 6. Profile skeleton + query expansion
# ---------------------------------------------------------------------------

def merge_query_keywords(cv_phrases, market=None):
    """Crawl keyword list: the proven market keywords first, then CV keywords.

    A CV phrase is only admitted when it normalises onto the proven market
    vocabulary (case-insensitive dedup): an unproven phrase would generate crawl
    URLs no previous sweep ever validated.  Phrases outside that vocabulary are
    the CV's *lexicon* extension and are carried by role.strong_keywords /
    role.weak_keywords instead -- which is what keeps the proven query counts
    (glints 14x3, linkedin 14x3x2) intact.
    """
    market = list(MARKET_QUERIES if market is None else market)
    known = {norm(k) for k in market}
    out = []
    for kw in market + [c for c in (cv_phrases or []) if norm(c) in known]:
        if norm(kw) not in {norm(x) for x in out}:
            out.append(kw)
    return out


def default_queries(cv_phrases=None):
    """profile["queries"] -- per-platform keyword/location config."""
    keywords = merge_query_keywords(cv_phrases)
    queries = {}
    for platform, locations in PLATFORM_LOCATIONS.items():
        cfg = {"keywords": list(keywords), "locations": _clean_locations(locations)}
        if platform == "linkedin":
            cfg["time_ranges"] = list(LINKEDIN_TIME_RANGES)
        if platform == "dealls":
            cfg["location_filter_supported"] = False
        queries[platform] = cfg
    return queries


def _clean_locations(locations):
    return [dict(loc) if isinstance(loc, dict) else loc for loc in locations]


def base_profile(cv_path=None, cv_sha256=None, cv_pages_value=None, cv_phrases=None):
    """A complete draft profile with every user-owned field empty."""
    band = DEFAULT_LEXICON["salary_band"]
    return {
        "version": 1,
        "status": "draft",
        "generated_at": iso_now(),
        "source": {
            "cv_path": os.path.abspath(cv_path) if cv_path else None,
            "cv_sha256": cv_sha256,
            "cv_pages": cv_pages_value,
            "extractor": "deterministic-lexicon",
        },
        "candidate": {
            "name": leaf(),
            "email": leaf(),
            "phone": leaf(),
            "linkedin": leaf(),
        },
        "role": {
            "titles": [],
            "strong_keywords": list(DEFAULT_LEXICON["role_strong"]),
            "weak_keywords": list(DEFAULT_LEXICON["role_weak"]),
            "sales_exclusions": list(DEFAULT_LEXICON["salesish"]),
            "seniority": {"value": None, "source": "derived", "evidence": None},
            "experience_years": {"value": None, "source": "derived", "evidence": None},
            "education": leaf(),
            "languages": [],
            "ats_terms": [],
            "tool_terms": [],
        },
        "geo": {"cities": [], "suburbs": [], "other_cities": [], "exclude_patterns": [], "source": "user"},
        "salary": {
            "min": None,
            "max": None,
            "max_reasonable": band["max_reasonable"],
            "currency": "IDR",
            "source": "user",
        },
        "level": {
            "staff": list(DEFAULT_LEXICON["level_staff"]),
            "supervisor": list(DEFAULT_LEXICON["level_sup"]),
            "manager": list(DEFAULT_LEXICON["level_mgr"]),
        },
        "industry_hints": list(DEFAULT_LEXICON["industry_hint"]),
        "exclude_terms": {k: list(v) for k, v in DEFAULT_LEXICON["exclude_terms"].items()},
        "thresholds": dict(DEFAULT_THRESHOLDS),
        "queries": default_queries(cv_phrases),
    }


def queries_for(profile, platform, max_queries=None):
    """Expand profile["queries"][platform] into the flat {kw, loc, tpr?, geo_id?}
    list scripts/sweep.js feeds to an adapter's buildUrl().

    Only LinkedIn has time_ranges, so only LinkedIn emits `tpr`.
    """
    cfg_all = profile.get("queries") or {}
    if platform not in cfg_all:
        raise KeyError(f"platform {platform!r} tidak ada di profile.queries; tersedia: {sorted(cfg_all)}")
    cfg = cfg_all[platform] or {}
    keywords = [k for k in (cfg.get("keywords") or []) if k]
    locations = cfg.get("locations") or []
    time_ranges = cfg.get("time_ranges") or [None]

    out = []
    for kw in keywords:
        for loc in locations:
            if isinstance(loc, dict):
                name, geo_id = loc.get("name") or "", loc.get("id")
            else:
                name, geo_id = loc, None
            for tpr in time_ranges:
                rec = {"kw": kw, "loc": name}
                if tpr:
                    rec["tpr"] = tpr
                if geo_id:
                    rec["geo_id"] = geo_id
                out.append(rec)
    if max_queries is not None:
        out = out[:max_queries]
    return out


# ---------------------------------------------------------------------------
# 7. I/O + confirmation gate
# ---------------------------------------------------------------------------

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path, profile):
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(profile, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp, path)
    return path


def is_empty(value):
    return value is None or value == "" or value == []


def user_owned_fields(profile):
    """[(path, value)] for every node the CV cannot supply (source == 'user')."""
    found = []

    def walk(node, path):
        if isinstance(node, dict) and node.get("source") == "user":
            if "value" in node:
                found.append((path, node.get("value")))
                return
            for k, v in node.items():
                if k in ("source", "evidence"):
                    continue
                found.append((f"{path}.{k}" if path else k, v))
            return
        if isinstance(node, dict):
            for k, v in node.items():
                walk(v, f"{path}.{k}" if path else k)
        elif isinstance(node, list):
            for i, v in enumerate(node):
                walk(v, f"{path}[{i}]")

    walk(profile, "")
    return found


def confirmation_checklist(profile):
    """Human-readable checklist of every user-owned field and its current value."""
    lines = []
    for path, value in user_owned_fields(profile):
        shown = "(kosong)" if is_empty(value) else json.dumps(value, ensure_ascii=False)
        lines.append(f"  - {path}: {shown}")
    return lines


def validate(profile):
    """Return a list of human-readable problems; empty list == valid."""
    problems = []
    if not isinstance(profile, dict):
        return ["profile bukan object JSON"]

    if profile.get("version") != 1:
        problems.append(f"version harus 1, ditemukan {profile.get('version')!r}")
    if profile.get("status") not in ("draft", "confirmed"):
        problems.append(f"status harus 'draft' atau 'confirmed', ditemukan {profile.get('status')!r}")

    src = profile.get("source") or {}
    for field in ("cv_path", "cv_sha256", "extractor"):
        if not src.get(field):
            problems.append(f"source.{field} kosong")
    if not isinstance(src.get("cv_pages"), int) or src.get("cv_pages") < 1:
        problems.append(f"source.cv_pages harus integer >= 1, ditemukan {src.get('cv_pages')!r}")

    candidate = profile.get("candidate") or {}
    for field in ("name", "email", "phone", "linkedin"):
        node = candidate.get(field)
        if not isinstance(node, dict) or is_empty(node.get("value")):
            problems.append(f"candidate.{field} kosong (tidak bisa dibaca dari CV)")
        elif node.get("source") == "cv" and not node.get("evidence"):
            problems.append(f"candidate.{field} bersumber 'cv' tanpa evidence")

    role = profile.get("role") or {}
    if not role.get("titles"):
        problems.append("role.titles kosong (tidak ada judul posisi terbaca dari CV)")
    for i, node in enumerate(role.get("titles") or []):
        if not isinstance(node, dict) or is_empty(node.get("value")):
            problems.append(f"role.titles[{i}] tidak punya value")
        elif not node.get("evidence"):
            problems.append(f"role.titles[{i}] tanpa evidence")
    for i, node in enumerate(role.get("employers") or []):
        if not isinstance(node, dict) or is_empty(node.get("value")) or not node.get("evidence"):
            problems.append(f"role.employers[{i}] tidak punya value/evidence")
    for i, node in enumerate(role.get("ats_terms") or []):
        if not isinstance(node, dict) or is_empty(node.get("value")) or not node.get("evidence"):
            problems.append(f"role.ats_terms[{i}] tidak punya value/evidence")
    for i, node in enumerate(role.get("tool_terms") or []):
        if not isinstance(node, dict) or is_empty(node.get("value")) or not node.get("evidence"):
            problems.append(f"role.tool_terms[{i}] tidak punya value/evidence")
    scoring = {norm(k) for k in (role.get("strong_keywords") or []) + (role.get("weak_keywords") or [])}
    leaked = [t for t in TOOL_TERMS if norm(t) in scoring]
    if leaked:
        problems.append(
            "alat/sistem dipromosikan ke role matching (harus di role.tool_terms saja): " + ", ".join(leaked)
        )
    if not role.get("strong_keywords"):
        problems.append("role.strong_keywords kosong")
    if not role.get("weak_keywords"):
        problems.append("role.weak_keywords kosong")
    if is_empty((role.get("seniority") or {}).get("value")):
        problems.append("role.seniority.value kosong")
    exp = role.get("experience_years") or {}
    if not isinstance(exp.get("value"), int) or exp.get("value") < 0:
        problems.append(f"role.experience_years.value harus integer >= 0, ditemukan {exp.get('value')!r}")
    elif not exp.get("evidence"):
        problems.append("role.experience_years tanpa evidence (aritmetika tanggal wajib dicatat)")

    levels = profile.get("level") or {}
    for bucket in ("staff", "supervisor", "manager"):
        if not levels.get(bucket):
            problems.append(f"level.{bucket} kosong")
    if not profile.get("industry_hints"):
        problems.append("industry_hints kosong")
    if not profile.get("exclude_terms"):
        problems.append("exclude_terms kosong")

    thresholds = profile.get("thresholds") or {}
    for key in ("min_role_score", "top_n", "fresh_days_good", "fresh_days_ok", "max_required_experience"):
        if not isinstance(thresholds.get(key), int):
            problems.append(f"thresholds.{key} harus integer, ditemukan {thresholds.get(key)!r}")
    if (isinstance(thresholds.get("fresh_days_good"), int)
            and isinstance(thresholds.get("fresh_days_ok"), int)
            and thresholds["fresh_days_good"] > thresholds["fresh_days_ok"]):
        problems.append("thresholds tidak konsisten: fresh_days_good > fresh_days_ok")

    queries = profile.get("queries") or {}
    for platform in PLATFORM_LOCATIONS:
        cfg = queries.get(platform)
        if not isinstance(cfg, dict):
            problems.append(f"queries.{platform} tidak ada")
            continue
        if not cfg.get("keywords"):
            problems.append(f"queries.{platform}.keywords kosong")
        if not cfg.get("locations"):
            problems.append(f"queries.{platform}.locations kosong")
        if platform == "linkedin" and not cfg.get("time_ranges"):
            problems.append("queries.linkedin.time_ranges kosong")
        if platform == "dealls" and cfg.get("location_filter_supported") is not False:
            problems.append("queries.dealls.location_filter_supported harus false (URL Dealls tidak menerima lokasi)")
        for loc in cfg.get("locations") or []:
            if isinstance(loc, dict) and not loc.get("id"):
                problems.append(f"queries.{platform}.locations punya entry tanpa id: {loc!r}")

    salary = profile.get("salary") or {}
    for path, value in user_owned_fields(profile):
        if is_empty(value):
            problems.append(f"user field kosong: {path} (needs-user-input)")
    smin, smax = salary.get("min"), salary.get("max")
    if isinstance(smin, int) and isinstance(smax, int):
        if smax < smin:
            problems.append(f"geo/salary tidak konsisten: salary.max ({smax}) < salary.min ({smin})")
        cap = salary.get("max_reasonable")
        if isinstance(cap, int) and smax > cap:
            problems.append(f"salary tidak konsisten: salary.max ({smax}) > salary.max_reasonable ({cap})")
        if smin < 0 or smax < 0:
            problems.append("salary tidak boleh negatif")
    if salary.get("currency") != "IDR":
        problems.append(f"salary.currency harus IDR, ditemukan {salary.get('currency')!r}")

    return problems
