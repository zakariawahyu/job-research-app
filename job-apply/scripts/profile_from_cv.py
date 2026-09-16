#!/usr/bin/env python3
"""profile_from_cv.py -- build job-apply/profile.json from a CV (pipeline phase 1).

    python3 scripts/profile_from_cv.py <cv-path> [--out profile.json]
                                       [--confirm] [--print-queries PLATFORM]

The draft derivation is deterministic and lexicon-driven: candidate identity via
regex, role titles/keywords by matching the CV against DEFAULT_LEXICON and the
ATS/EXIM vocabulary, seniority from the level lists, and years of experience from
the date ranges in the CV (the arithmetic is recorded in `evidence`).

Nothing is invented.  Every CV-derived leaf carries
{"value", "source", "evidence"} where `evidence` is the literal substring of the
CV.  Fields a CV cannot supply (expected salary, commute area, location
exclusions) are written with an empty value and source "user", then listed by the
confirmation checklist; `--confirm` refuses until a human fills them.
"""
from __future__ import annotations

import argparse
import datetime
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import profile_lib as pl  # noqa: E402

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.join(os.path.dirname(SCRIPT_DIR), "profile.json")

MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
}
_MONTH_ALT = "|".join(MONTHS)
DATE_RANGE_RE = re.compile(
    r"(?P<m1>" + _MONTH_ALT + r")\s+(?P<y1>\d{4})\s*[-\u2013\u2014]\s*"
    r"(?:(?P<m2>" + _MONTH_ALT + r")\s+(?P<y2>\d{4})|(?P<present>Present|Sekarang|Now))",
    re.IGNORECASE,
)
TITLE_LINE_RE = re.compile(
    r"^(?P<title>[A-Z][^\n]{2,60}?)\s{3,}(?P<date>[A-Z][a-z]+\s+\d{4}\s*[-\u2013\u2014]\s*"
    r"(?:[A-Z][a-z]+\s+\d{4}|Present))\s*$",
    re.MULTILINE,
)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+62|62|0)[\s\-]?8[\d\s\-]{7,14}")
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:[a-z]{2,3}\.)?linkedin\.com/(?:in|pub)/[A-Za-z0-9\-_%]+", re.I)
NAME_RE = re.compile(r"^[A-Z][A-Za-z.'\- ]{3,60}$")
EDU_WORDS = ("university", "universitas", "institut", "politeknik", "college", "sekolah tinggi")
DEGREE_WORDS = ("bachelor", "master", "doctor", "diploma", "sarjana", "magister")
NOT_A_TITLE = ("university", "universitas", "institut", "politeknik", "college", "school")

# CV-detected EXIM terms that belong in the strong (role-scoring) lexicon.
# Tool/system names are deliberately absent: they go to role.tool_terms instead,
# because role matching scans the whole listing blob and a finance/IT ad that
# merely mentions SAP is not an EXIM documentation role.
STRONG_EXT_TERMS = {
    "PIB", "PEB", "PPJK", "HS Code", "Customs Clearance", "Kepabeanan", "Ekspedisi",
    "EMKL", "Bill of Lading", "Delivery Order", "Freight Forwarding", "Export Import",
}


# ---------------------------------------------------------------------------
# CV -> profile derivation
# ---------------------------------------------------------------------------

def derive_identity(text):
    candidate = {}
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

    name_line = ""
    for ln in lines[:6]:
        if "@" in ln or "|" in ln or any(ch.isdigit() for ch in ln):
            continue
        if NAME_RE.match(ln) and len(ln.split()) >= 2 and ln.upper() == ln:
            name_line = ln
            break
    candidate["name"] = pl.leaf(name_line.title() if name_line else None,
                                "cv" if name_line else "user",
                                name_line or None)

    m = EMAIL_RE.search(text)
    candidate["email"] = pl.leaf(m.group(0) if m else None, "cv" if m else "user",
                                 m.group(0) if m else None)

    m = PHONE_RE.search(text)
    phone = m.group(0).strip() if m else None
    candidate["phone"] = pl.leaf(phone, "cv" if m else "user", phone)

    m = LINKEDIN_RE.search(text)
    linkedin = None
    if m:
        linkedin = "https://" + m.group(0).split("://")[-1]
        linkedin = re.sub(r"^https://(?:www\.)?", "https://", linkedin)
    candidate["linkedin"] = pl.leaf(linkedin, "cv" if m else "user", m.group(0) if m else None)
    return candidate


def derive_titles(text):
    titles = []
    lines = text.splitlines()
    name_idx = next((i for i, ln in enumerate(lines)
                     if NAME_RE.match(ln.strip()) and ln.strip().upper() == ln.strip()), 0)
    for ln in lines[name_idx + 1:name_idx + 4]:
        if "|" in ln:
            for part in ln.split("|"):
                part = part.strip()
                if part and not any(w in part.lower() for w in NOT_A_TITLE):
                    titles.append(pl.leaf(part, "cv", ln.strip()))
            break

    for m in TITLE_LINE_RE.finditer(text):
        value = re.sub(r"\s+", " ", m.group("title")).strip()
        low = value.lower()
        if any(w in low for w in NOT_A_TITLE) or any(w in low for w in DEGREE_WORDS):
            continue
        titles.append(pl.leaf(value, "cv", m.group(0).strip()))

    out, seen = [], set()
    for node in titles:
        key = pl.norm(node["value"])
        if key and key not in seen:
            seen.add(key)
            out.append(node)
    return out


def derive_ats_terms(text):
    found = []
    for canonical, patterns in pl.ATS_TERMS.items():
        for pat in patterns:
            m = re.search(pat, text)
            if m:
                found.append(pl.leaf(canonical, "cv", pl.evidence_line(text, m.group(0))))
                break
    return found


def derive_tool_terms(text):
    """CV tools/systems/platforms -- recorded for traceability, never scored."""
    found = []
    for canonical, patterns in pl.TOOL_TERMS.items():
        for pat in patterns:
            m = re.search(pat, text)
            if m:
                found.append(pl.leaf(canonical, "cv", pl.evidence_line(text, m.group(0))))
                break
    return found


def derive_employers(text):
    """Company name on the line right after each work-experience title line."""
    out, seen = [], set()
    for m in TITLE_LINE_RE.finditer(text):
        title = m.group("title").lower()
        if any(w in title for w in NOT_A_TITLE) or any(w in title for w in DEGREE_WORDS):
            continue
        nxt = next((ln.strip() for ln in text[m.end():].splitlines() if ln.strip()), "")
        if not nxt or "@" in nxt or "|" in nxt:
            continue
        company = re.split(r"\s{2,}", nxt)[0].strip()
        low = company.lower()
        if len(company) < 3 or any(w in low for w in NOT_A_TITLE) or any(w in low for w in DEGREE_WORDS):
            continue
        key = pl.norm(company)
        if key and key not in seen:
            seen.add(key)
            out.append(pl.leaf(company, "cv", nxt))
    return out


def derive_education(text):
    lines = text.splitlines()
    degree = uni = ""
    degree_idx = uni_idx = -1
    for i, ln in enumerate(lines):
        low = ln.lower()
        if not uni and any(w in low for w in EDU_WORDS):
            uni, uni_idx = re.sub(r"\s{2,}.*$", "", ln.strip()).strip(), i
        if not degree and any(w in low for w in DEGREE_WORDS):
            degree, degree_idx = re.sub(r"\s{2,}.*$", "", ln.strip()).strip(), i
    if not uni and not degree:
        return pl.leaf(None, "user", None)

    dates = ""
    for idx in (degree_idx, uni_idx, degree_idx - 1, uni_idx + 1, uni_idx - 1, degree_idx + 1):
        if 0 <= idx < len(lines):
            m = DATE_RANGE_RE.search(lines[idx])
            if m:
                dates = m.group(0).strip()
                break

    value = ", ".join(p for p in (degree, uni) if p)
    if dates:
        value = f"{value} ({dates})"
    evidence = " | ".join(e for e in (pl.evidence_line(text, degree) if degree else "",
                                      pl.evidence_line(text, uni) if uni else "") if e)
    return pl.leaf(value, "cv", evidence)


def employment_spans(text, today=None):
    """(start_month, end_month, literal_range) for every WORK EXPERIENCE entry.

    Dates are read from the job-title lines (title + range on the same line) so
    the EDUCATION date range never leaks into the experience total.
    """
    today = today or datetime.date.today()
    spans = []
    for m in TITLE_LINE_RE.finditer(text):
        title = m.group("title").lower()
        if any(w in title for w in NOT_A_TITLE) or any(w in title for w in DEGREE_WORDS):
            continue
        d = DATE_RANGE_RE.search(m.group("date"))
        if not d:
            continue
        start = int(d.group("y1")) * 12 + MONTHS[d.group("m1").lower()]
        if d.group("present"):
            end = today.year * 12 + today.month
        else:
            end = int(d.group("y2")) * 12 + MONTHS[d.group("m2").lower()]
        spans.append((start, end, d.group(0).strip()))
    return spans


def derive_experience(text, today=None):
    """Years of experience = union of the CV's employment date ranges, floored."""
    today = today or datetime.date.today()
    spans = employment_spans(text, today)
    if not spans:
        return pl.leaf(0, "derived", "tidak ada rentang tanggal kerja yang terbaca di CV")

    spans.sort(key=lambda s: (s[0], s[1]))
    merged = []
    for start, end, _raw in spans:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    total = sum(end - start for start, end in merged)
    years = total // 12

    seen, shown = set(), []
    for _start, _end, raw in spans:
        key = re.sub(r"\s+", " ", raw)
        if key not in seen:
            seen.add(key)
            shown.append(key)
    evidence = (
        f"rentang tanggal kerja di CV: {' + '.join(shown)} -> digabung (rentang tumpang tindih/"
        f"bulan berjalan dihitung sekali) = {total} bulan; {total} // 12 = {years} tahun"
    )
    return pl.leaf(years, "derived", evidence)


def derive_languages(text):
    out = []
    for name in pl.LANGUAGES:
        m = re.search(r"\b" + re.escape(name) + r"\b", text)
        if not m:
            continue
        line = pl.evidence_line(text, m.group(0))
        level = ""
        mm = re.search(re.escape(name) + r"\s*[\u2014:-]\s*([A-Za-z]+)", line or text)
        if mm:
            level = mm.group(1)
        out.append(pl.leaf(f"{name} — {level}" if level else name, "cv", line or text))
    return out


def derive_seniority(titles):
    joined = " | ".join(pl.norm(t["value"]) for t in titles)
    for level, terms in (("manager", pl.DEFAULT_LEXICON["level_mgr"]),
                         ("supervisor", pl.DEFAULT_LEXICON["level_sup"]),
                         ("staff", pl.DEFAULT_LEXICON["level_staff"])):
        hit = next((t for t in terms if t in joined), None)
        if hit:
            return {"value": level, "source": "derived",
                    "evidence": f"judul CV cocok '{hit.strip()}' di level_{level}"}
    return {"value": "staff", "source": "derived",
            "evidence": "tidak ada penanda level eksplisit; asumsi staff"}


def build_profile(cv_path):
    text = pl.cv_text(cv_path)
    titles = derive_titles(text)
    ats = derive_ats_terms(text)

    cv_phrases = [t["value"] for t in titles] + [a["value"] for a in ats]
    profile = pl.base_profile(
        cv_path=cv_path,
        cv_sha256=pl.sha256_file(cv_path),
        cv_pages_value=pl.cv_pages(cv_path),
        cv_phrases=cv_phrases,
    )

    profile["candidate"] = derive_identity(text)
    profile["role"]["titles"] = titles
    profile["role"]["employers"] = derive_employers(text)
    profile["role"]["ats_terms"] = ats
    profile["role"]["tool_terms"] = derive_tool_terms(text)
    profile["role"]["education"] = derive_education(text)
    profile["role"]["languages"] = derive_languages(text)
    profile["role"]["experience_years"] = derive_experience(text)
    profile["role"]["seniority"] = derive_seniority(titles)

    strong_ext = [a["value"].lower() for a in ats if a["value"] in STRONG_EXT_TERMS]
    profile["role"]["strong_keywords"] = pl.dedup_ci(profile["role"]["strong_keywords"] + strong_ext)
    # role.weak_keywords stays exactly DEFAULT_LEXICON["role_weak"]: the CV's tool
    # names extend role.tool_terms, not the scoring lexicon.
    return profile


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def print_draft_summary(profile, path):
    cand, role = profile["candidate"], profile["role"]
    src = profile["source"]
    print(f"[ok] draft -> {path}")
    print(f"     source: {src['cv_path']}  sha256={src['cv_sha256'][:12]}…  pages={src['cv_pages']}")
    for field in ("name", "email", "phone", "linkedin"):
        node = cand[field]
        print(f"     {field:8}: {node['value']}  [{node['source']}]")
    print("     titles  : " + " | ".join(t["value"] for t in role["titles"]))
    print("     employer: " + " | ".join(e["value"] for e in role.get("employers") or []))
    print("     ats     : " + ", ".join(a["value"] for a in role["ats_terms"]))
    print("     tools   : " + ", ".join(t["value"] for t in role.get("tool_terms") or []))
    print(f"     exp     : {role['experience_years']['value']} tahun ({role['seniority']['value']})")
    print("     education: " + str((role.get("education") or {}).get("value")))


def print_checklist(profile):
    print('Confirmation checklist -- field milik pengguna (source="user"):')
    for line in pl.confirmation_checklist(profile):
        print(line)
    print("Isi field di atas di profile.json, lalu jalankan ulang dengan --confirm.")


def cmd_print_queries(profile, platform):
    try:
        queries = pl.queries_for(profile, platform)
    except KeyError as exc:
        print(f"[!] {exc}", file=sys.stderr)
        return 2
    cfg = profile["queries"][platform]
    width = len(str(len(queries))) or 1
    for i, q in enumerate(queries, 1):
        extra = f" tpr={q['tpr']}" if q.get("tpr") else ""
        extra += f" geo_id={q['geo_id']}" if q.get("geo_id") else ""
        print(f"  {i:>{width}}. kw={q['kw']!r} loc={q['loc']!r}{extra}")
    print(f"queries: {platform} ({len(cfg['keywords'])} keywords x {len(cfg['locations'])} locations"
          + (f" x {len(cfg.get('time_ranges') or [])} time_ranges" if cfg.get("time_ranges") else "")
          + f") = {len(queries)}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="Derive job-apply/profile.json from a CV.")
    ap.add_argument("cv_path", nargs="?", help="path to the CV (.pdf, .docx, .txt, .md)")
    ap.add_argument("--out", default=DEFAULT_OUT, help=f"output profile (default: {DEFAULT_OUT})")
    ap.add_argument("--confirm", action="store_true",
                    help="validate the filled profile and flip status to 'confirmed'")
    ap.add_argument("--print-queries", metavar="PLATFORM",
                    help="print the expanded query list for a platform and exit")
    args = ap.parse_args(argv)

    out = os.path.abspath(args.out)
    have_out = os.path.exists(out)

    if not args.cv_path and not (args.print_queries and have_out):
        ap.error("cv_path wajib diisi (kecuali --print-queries dengan --out yang sudah ada)")

    if args.confirm:
        if not have_out:
            print(f"[!] {out} belum ada -- jalankan tanpa --confirm dulu untuk membuat draft", file=sys.stderr)
            return 2
        profile = pl.load(out)
        problems = pl.validate(profile)
        if problems:
            print(f"[!] profil belum bisa dikonfirmasi -- {len(problems)} masalah:", file=sys.stderr)
            for p in problems:
                print(f"    - {p}", file=sys.stderr)
            return 2
        profile["status"] = "confirmed"
        pl.save(out, profile)
        print(f"[ok] profile confirmed -> {out}")
        return 0

    if args.print_queries and have_out:
        profile = pl.load(out)
    else:
        try:
            profile = build_profile(args.cv_path)
        except (FileNotFoundError, ValueError, RuntimeError) as exc:
            print(f"[!] {exc}", file=sys.stderr)
            return 2
        if not args.print_queries:
            pl.save(out, profile)

    if args.print_queries:
        return cmd_print_queries(profile, args.print_queries)

    print_draft_summary(profile, out)
    print_checklist(profile)
    return 0


if __name__ == "__main__":
    sys.exit(main())
