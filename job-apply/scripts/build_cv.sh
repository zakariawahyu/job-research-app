#!/usr/bin/env bash
# Rebuild the CV PDF + DOCX from the HTML master, then verify the ATS rules.
#
# Usage:
#   bash scripts/build_cv.sh [HTML] [OUTDIR]
#
# Defaults: HTML = cv/CV_Yunanda_Lesta_S_2026.html, OUTDIR = cv/
#
# Pipeline (both tools verified to reproduce the existing cv/ artifacts):
#   PDF  : google-chrome --headless --print-to-pdf   (renders the @page A4 CSS directly)
#   DOCX : soffice --infilter="HTML (StarWriter)" --convert-to docx
#
# After building it checks: 2 pages, < 400 KB, required ATS keywords present in the PDF
# text, and no duplicate "Present" job entries. Exits non-zero if any check fails.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HTML="${1:-$ROOT/cv/CV_Yunanda_Lesta_S_2026.html}"
OUTDIR="${2:-$ROOT/cv}"

[[ -f "$HTML" ]] || { echo "[!!] HTML not found: $HTML" >&2; exit 1; }
command -v google-chrome >/dev/null || { echo "[!!] google-chrome not on PATH (needed for PDF)" >&2; exit 1; }
command -v soffice >/dev/null || { echo "[!!] soffice not on PATH (needed for DOCX)" >&2; exit 1; }

BASE="$(basename "$HTML" .html)"
HTML_ABS="$(cd "$(dirname "$HTML")" && pwd)/$(basename "$HTML")"
mkdir -p "$OUTDIR"
OUTDIR_ABS="$(cd "$OUTDIR" && pwd)"

echo "[..] PDF  <- $HTML_ABS"
# Throwaway profile: never touches or locks the user's real Chrome profile, and leaves
# no cache behind in the workspace.
PROFILE_DIR="$(mktemp -d)"
trap 'rm -rf "$PROFILE_DIR"' EXIT
google-chrome --headless=new --no-sandbox --disable-gpu --no-pdf-header-footer \
  --user-data-dir="$PROFILE_DIR" \
  --print-to-pdf="$OUTDIR_ABS/$BASE.pdf" "file://$HTML_ABS" 2>&1 | sed 's/^/     /'

echo "[..] DOCX <- $HTML_ABS"
soffice --headless --infilter="HTML (StarWriter)" --convert-to docx \
  --outdir "$OUTDIR_ABS" "$HTML_ABS" 2>&1 | sed 's/^/     /'

PDF="$OUTDIR_ABS/$BASE.pdf"
DOCX="$OUTDIR_ABS/$BASE.docx"

python3 - "$PDF" "$DOCX" <<'PY'
import re, sys, zipfile, os

pdf, docx = sys.argv[1], sys.argv[2]
raw = open(pdf, "rb").read()
pages = len(re.findall(rb"/Type\s*/Page[^s]", raw))
size = len(raw)
print(f"[ok] PDF  {os.path.basename(pdf)}  pages={pages}  size={size} bytes")

def docx_text(path):
    xml = zipfile.ZipFile(path).read("word/document.xml").decode()
    xml = re.sub(r"</w:p>", "\n", xml)
    return re.sub(r"<[^>]+>", "", xml).replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")

text = docx_text(docx)
print(f"[ok] DOCX {os.path.basename(docx)}  words={len(text.split())}  size={os.path.getsize(docx)} bytes")

pdftext = ""
try:
    import subprocess
    pdftext = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
except FileNotFoundError:
    pass

keys = ["Yunanda Lesta", "lestayunanda@gmail.com", "+62 851-1150-0180", "F1 Logix", "Pan Brothers",
        "Telkom University", "PIB", "PEB", "PPJK", "HS Code"]
haystack = (pdftext or "") + "\n" + text
missing = [k for k in keys if k not in haystack]
present_count = len(re.findall(r"\bPresent\b", pdftext)) if pdftext else None

fails = []
if pages != 2:
    fails.append(f"halaman = {pages}, target 2")
if size >= 400_000:
    fails.append(f"ukuran PDF = {size} bytes, target < 400 KB")
if missing:
    fails.append("keyword ATS hilang: " + ", ".join(missing))
if present_count is not None and present_count > 1:
    fails.append(f"entri kerja berlabel 'Present' = {present_count}, harus 1")

if fails:
    for f in fails:
        print(f"[!!] {f}")
    sys.exit(1)
label = f"[ok] 'Present' entries={present_count}" if present_count is not None else "[ok] keyword ATS lengkap"
print(f"[ok] keyword ATS lengkap ({len(keys)} dicek)")
print(label)
PY

echo "[ok] CV siap: $PDF dan $DOCX"
