#!/usr/bin/env bash
# job-apply/scripts/env_check.sh - preflight checklist for the job-apply pipeline.
#
# USAGE
#   bash job-apply/scripts/env_check.sh
#
# PIPELINE THIS CHECKS
#   CV (pdf/docx) -> profile.json -> sweep 5 portals -> raw/*.json -> listings.csv
#   There is no apply phase: the pipeline ends at a mature listing plus its URL.
#
# WHAT IT REPORTS (one [ok] / [!!] line each)
#   CORE (these decide the exit code)
#     python3 >= 3.10    the pipeline's only runtime; stdlib only, no pip/uv installs
#     google-chrome      harness/CDP driver for the sweeps (scripts/chrome.sh)
#     node               syntax-checks / hosts the sweep scripts
#     pdftotext          profile_from_cv.py extracts CV text with it (poppler-utils)
#     raw/               directory holding the per-platform sweep output
#     scripts/profile_lib.py, profile_from_cv.py, build_listings.py, sweep.js
#                        the pipeline itself (presence)
#     scripts/adapters/<platform>.js for all five platforms
#                        per-portal URL grammar + card extractor
#     profile.json       the candidate profile; must exist and be status=confirmed
#   INFO (reported, does not fail the check)
#     raw/*.json                     pages + cards per platform, pages with errors
#     raw/_smoke_*.json              adapter smoke runs (not part of the pipeline)
#     profile/*/Default/Cookies      whether a saved platform login is present
#     listings.csv                   current tracker size and status breakdown
#     scripts/build_cv.sh + cv/*      optional ATS CV track (needs soffice for DOCX)
#
#   Exit 0 = every CORE prerequisite present, 1 = something core is missing.
#   Nothing is installed, downloaded or modified; this only inspects the machine.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"           # job-apply/
PLATFORMS=(jobstreet glints dealls kalibrr linkedin)
fail=0

ok()  { printf '[ok] %s\n' "$*"; }
bad() { printf '[!!] %s\n' "$*"; }
info() { printf '[--] %s\n' "$*"; }

echo "[--] workspace: $ROOT"

# --- python3 (core) -----------------------------------------------------------
if command -v python3 >/dev/null 2>&1; then
  pyver="$(python3 --version 2>&1)"
  if python3 -c 'import sys; raise SystemExit(0 if sys.version_info[:2] >= (3, 10) else 1)'; then
    ok "$pyver (>= 3.10 required; stdlib only)"
  else
    bad "$pyver is older than the required 3.10"
    fail=1
  fi
else
  bad "python3 not found on PATH"
  fail=1
fi

# --- node + browser + pdftotext (core) ----------------------------------------
for tool in node google-chrome pdftotext; do
  if command -v "$tool" >/dev/null 2>&1; then
    ok "$tool -> $(command -v "$tool")"
  else
    case "$tool" in
      pdftotext) bad "pdftotext not found on PATH (profile_from_cv.py needs it for PDF CVs; install poppler-utils)" ;;
      *)         bad "$tool not found on PATH" ;;
    esac
    fail=1
  fi
done

# --- pipeline scripts (core) --------------------------------------------------
for script in profile_lib.py profile_from_cv.py build_listings.py sweep.js; do
  if [[ -f "$ROOT/scripts/$script" ]]; then
    ok "scripts/$script present"
  else
    bad "scripts/$script missing"
    fail=1
  fi
done

# --- per-platform adapters (core) --------------------------------------------
for platform in "${PLATFORMS[@]}"; do
  adapter="$ROOT/scripts/adapters/$platform.js"
  if [[ ! -f "$adapter" ]]; then
    bad "scripts/adapters/$platform.js missing (no way to crawl $platform)"
    fail=1
  elif ! node --check "$adapter" >/dev/null 2>&1; then
    bad "scripts/adapters/$platform.js present but fails 'node --check'"
    fail=1
  else
    ok "scripts/adapters/$platform.js present and parses"
  fi
done

# --- profile.json (core) ------------------------------------------------------
if [[ -f "$ROOT/profile.json" ]]; then
  status="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("status","(no status)"))' "$ROOT/profile.json" 2>/dev/null || echo "(unreadable)")"
  if [[ "$status" == "confirmed" ]]; then
    ok "profile.json present, status=confirmed"
  else
    bad "profile.json status=$status (run: python3 scripts/profile_from_cv.py <cv-path> --confirm)"
    fail=1
  fi
else
  bad "profile.json missing (run: python3 scripts/profile_from_cv.py <cv-path>)"
  fail=1
fi

# --- raw sweep output (core dir, informational counts) ------------------------
if [[ -d "$ROOT/raw" ]]; then
  ok "raw/ -> $ROOT/raw"
  python3 - "$ROOT/raw" "${PLATFORMS[@]}" <<'PY'
import glob, json, os, sys

root, platforms = sys.argv[1], sys.argv[2:]
present = 0
for platform in platforms:
    path = os.path.join(root, f"{platform}.json")
    if not os.path.exists(path):
        print(f"[!!] raw/{platform}.json missing (never crawled, or the sweep failed)")
        continue
    try:
        with open(path, encoding="utf-8") as fh:
            pages = json.load(fh)
    except Exception as exc:
        print(f"[!!] raw/{platform}.json unreadable ({exc})")
        continue
    if not isinstance(pages, list):
        print(f"[!!] raw/{platform}.json: expected a JSON array of pages, got {type(pages).__name__}")
        continue
    cards = sum(len(p.get("cards") or []) for p in pages)
    errs = sum(1 for p in pages if p.get("error"))
    present += 1
    extra = f", {errs} page(s) with errors" if errs else ""
    print(f"[ok] raw/{platform}.json: {len(pages)} pages, {cards} cards{extra}")

smoke = sorted(glob.glob(os.path.join(root, "_smoke_*.json")))
for path in smoke:
    try:
        pages = json.load(open(path, encoding="utf-8"))
        cards = sum(len(p.get("cards") or []) for p in pages)
        print(f"[--] raw/{os.path.basename(path)}: {len(pages)} pages, {cards} cards (adapter smoke run)")
    except Exception as exc:
        print(f"[--] raw/{os.path.basename(path)}: unreadable ({exc})")
if not present:
    print("[!!] raw/: no platform sweeps at all")
PY
else
  bad "raw/ missing at $ROOT/raw"
  fail=1
fi

# --- optional CV track (informational: ATS CV builder) ------------------------
if [[ -f "$ROOT/scripts/build_cv.sh" ]]; then
  if command -v soffice >/dev/null 2>&1; then
    info "scripts/build_cv.sh present; soffice -> $(command -v soffice) (DOCX conversion available)"
  else
    info "scripts/build_cv.sh present but soffice is missing (PDF still renders via google-chrome; DOCX will not)"
  fi
  for artifact in "$ROOT"/cv/*.pdf "$ROOT"/cv/*.docx; do
    [[ -f "$artifact" ]] && info "cv/$(basename "$artifact"): $(stat -c%s "$artifact") bytes"
  done
else
  info "scripts/build_cv.sh absent (CV ATS track not installed; profile derives from the raw upload)"
fi

# --- durable Chrome profiles (informational: login state) --------------------
shopt -s nullglob
profiles=("$ROOT"/profile/*/)
if (( ${#profiles[@]} == 0 )); then
  info "profile/: no platform profiles yet (portals that require a login will hit the authwall)"
  echo "     start a logged-in profile with:"
  echo "     bash $SCRIPT_DIR/chrome.sh linkedin 9222 https://www.linkedin.com/login"
else
  for dir in "${profiles[@]}"; do
    name="$(basename "$dir")"
    if [[ -f "$dir/Default/Cookies" ]]; then
      ok "profile/$name: Default/Cookies EXISTS (saved login)"
    else
      info "profile/$name: Default/Cookies absent (no saved login yet; start it with chrome.sh and log in)"
    fi
  done
fi

# --- current deliverable (informational) --------------------------------------
if [[ -f "$ROOT/listings.csv" ]]; then
  python3 - "$ROOT/listings.csv" <<'PY'
import collections, csv, sys

with open(sys.argv[1], newline="") as fh:
    rows = list(csv.DictReader(fh))
counts = collections.Counter(r.get("status", "") for r in rows)
summary = ", ".join(f"{k}={v}" for k, v in counts.most_common())
print(f"[--] listings.csv: {len(rows)} rows ({summary})")
PY
else
  info "listings.csv not built yet (run: python3 scripts/build_listings.py)"
fi

if (( fail == 0 )); then
  echo "[ok] environment ready"
  exit 0
fi
echo "[!!] missing core prerequisites - fix the [!!] lines above"
exit 1
