#!/usr/bin/env python3
"""push_to_app.py -- bridge the local browser pipeline to the JobQuest app.

The app can crawl glints/dealls/kalibrr/linkedin from its server, but
JobStreet (Akamai-protected) still needs the logged-in Chrome sweep from
scripts/chrome.sh + sweep.js. This script replays job-apply/raw/*.json through
the app's POST /api/import endpoint, so every portal ends up in the same
per-user tracker.

Usage:
  python3 scripts/push_to_app.py --base https://jobquest-xi.vercel.app \
      --key <API_KEY>                       # push all platforms found in raw/
  python3 scripts/push_to_app.py --base http://localhost:3000 --key <KEY> \
      --platform jobstreet                  # or just one

The API key lives in the app: Pengaturan -> "API key". Auth is
`Authorization: Bearer <key>`; no cookies, no browser. Stdlib only.
"""
import argparse
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
PLATFORMS = ["jobstreet", "glints", "dealls", "kalibrr", "linkedin"]


def push(base, key, platform, dry=False):
    path = os.path.join(RAW, f"{platform}.json")
    if not os.path.exists(path):
        print(f"[skip] {platform}: tidak ada {path}")
        return True
    with open(path, encoding="utf-8") as f:
        pages = json.load(f)
    if not isinstance(pages, list):
        print(f"[skip] {platform}: raw bukan array halaman sweep")
        return False
    cards = sum(len(p.get("cards") or []) for p in pages if isinstance(p, dict))
    body = json.dumps({"platform": platform, "pages": pages}).encode()
    print(f"[push] {platform}: {len(pages)} halaman, {cards} card -> {base}/api/import")
    if dry:
        return True
    req = urllib.request.Request(
        base.rstrip("/") + "/api/import",
        data=body,
        headers={"content-type": "application/json", "authorization": f"Bearer {key}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            out = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        print(f"[fail] {platform}: HTTP {e.code} {e.read().decode()[:200]}")
        return False
    if not out.get("ok"):
        print(f"[fail] {platform}: {out}")
        return False
    print(f"[ ok ] {platform}: seen={out.get('seen')} added={out.get('added')} total={out.get('total')}")
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--base", required=True, help="URL aplikasi, mis. https://jobquest-xi.vercel.app")
    ap.add_argument("--key", required=True, help="API key (Pengaturan -> API key di aplikasi)")
    ap.add_argument("--platform", choices=PLATFORMS, help="satu platform saja (default: semua di raw/)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    targets = [args.platform] if args.platform else PLATFORMS
    ok = all(push(args.base, args.key, p, dry=args.dry_run) for p in targets)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
