#!/usr/bin/env python3
"""scrape_portals.py -- anti-ban web scraper untuk portal lowongan kerja Indonesia.

Mengisi raw/{platform}.json dengan format halaman yang sama persis dengan
sweep browser (scripts/sweep.js + scripts/adapters/*.js), sehingga hasilnya
langsung dipakai oleh:

    python3 scripts/build_listings.py   # dinormalisasi ke listings.csv
    python3 scripts/push_to_app.py      # POST /api/import ke app

PORTAL
------
  dealls    JSON API publik (api.sejutacita.id) di belakang dealls.com/loker
            (grammar & mapping: scripts/adapters/dealls.js).
  glints    Payload Next.js (__NEXT_DATA__) di halaman explore glints.com
            (scripts/adapters/glints.js).
  kalibrr   Payload Next.js (__NEXT_DATA__) di /home/te/<kw>[-jakarta]
            (scripts/adapters/kalibrr.js).
  linkedin  TIDAK didukung: search publik di-balance authwall (butuh login);
            dilewati dengan pesan. Gunakan scripts/chrome.sh + sweep.js.
  jobstreet TIDAK didukung: dilindungi Akamai (butuh Chrome logged-in);
            dilewati dengan pesan. Gunakan scripts/chrome.sh + sweep.js.

ANTI-BAN (semua bawaan)
-----------------------
  * Jeda acak ~3-9 detik antar-request (jitter + sesekali micro-break) supaya
    pola inter-arrival tidak seragam mekanis.
  * Rotasi User-Agent (Chrome/Firefox/Edge x Windows/Mac) + header realistis
    (Accept-Language id-ID, Referer, Sec-Fetch-*, Client Hints). Satu identitas
    browser dipertahankan selama satu sesi query -- seperti perangkat nyata --
    lalu dirotasi ulang di query berikutnya dan setiap kali kena 429/503.
  * Exponential backoff + jitter untuk 429/503/5xx/timeout/koneksi (menghormati
    Retry-After bila ada), max N retry lalu menyerah hanya pada URL tersebut.
  * Proxy pool terstruktur: --proxies-file (rotasi round-robin + blacklist skor).
  * robots.txt dicek per host sebelum request pertama (urllib.robotparser;
    4xx = bebas, 5xx = treat sebagai disallow-all, sesuai praktik umum).
  * Checkpoint tiap query: merge ke raw/{platform}.json + CSV, ditulis atomik
    (file .tmp lalu os.replace) sehingga data tidak hilang saat terputus.

ETIKA
-----
  Rate 3-9 detik = ~8-20 request/menit; tetap ada risiko ban dan portal bisa
  berubah tanpa pemberitahuan. Crawl hanya listing publik; detail lowongan
  dealls di-hydrate satu per satu dengan jeda penuh (boleh --skip-details).

CONTOH
------
  # Full crawl sesuai profile.queries (disarankan):
  python3 scripts/scrape_portals.py

  # Smoke test satu portal, satu query, tanpa detail (cepat):
  python3 scripts/scrape_portals.py --platform dealls --max-queries 1 --skip-details

  # Dengan proxy pool:
  python3 scripts/scrape_portals.py --proxies-file proxies.txt

  # Override query manual (JSON: {"dealls": [{"kw": "...", "loc": "..."}]}):
  python3 scripts/scrape_portals.py --queries-file queries.json
"""
from __future__ import annotations

import argparse
import csv
import datetime
import json
import os
import random
import re
import socket
import sys
import time
import unicodedata
import urllib.robotparser
from urllib.parse import quote, urlsplit, urlencode

import requests
from bs4 import BeautifulSoup

try:  # requests baru bisa dekode brotli bila backend-nya ada
    import brotli  # noqa: F401
    _HAS_BROTLI = True
except ImportError:
    try:
        import brotlicffi  # noqa: F401
        _HAS_BROTLI = True
    except ImportError:
        _HAS_BROTLI = False

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "raw")
PROFILE_PATH = os.path.join(ROOT, "profile.json")

SUPPORTED = ("dealls", "glints", "kalibrr")
UNSUPPORTED = {
    "linkedin": "search publik di-balance authwall (butuh login); gunakan sweep browser scripts/chrome.sh + sweep.js",
    "jobstreet": "dilindungi Akamai (butuh Chrome logged-in); gunakan scripts/chrome.sh + sweep.js",
}
PLATFORMS = list(SUPPORTED) + list(UNSUPPORTED)


# --------------------------------------------------------------------------- #
# 1. User-Agents & header profiles (Chrome / Firefox / Edge x Windows / Mac)
# --------------------------------------------------------------------------- #

UA_VERSIONS = {"chrome": 139, "firefox": 142, "edge": 139}
OS_CHOICES = ("Windows NT 10.0; Win64; x64", "Macintosh; Intel Mac OS X 10_15_7")


def build_session_profile(rng: random.Random) -> dict:
    """Satu identitas browser utk satu sesi: (UA, family, OS, Client Hints)."""
    browser = rng.choice(("chrome", "firefox", "edge"))
    os_str = rng.choice(OS_CHOICES)
    v = UA_VERSIONS[browser]
    if browser == "firefox":
        ua = f"Mozilla/5.0 ({os_str}; rv:{v}.0) Gecko/20100101 Firefox/{v}.0"
        sec_ch_ua = None
    else:
        ua = (f"Mozilla/5.0 ({os_str}) AppleWebKit/537.36 (KHTML, like Gecko) "
              f"Chrome/{v}.0.0.0 Safari/537.36")
        if browser == "edge":
            ua += f" Edg/{v}.0.0.0"
        brand_last = "Google Chrome" if browser == "chrome" else "Microsoft Edge"
        sec_ch_ua = f'"Chromium";v="{v}", "Not)A_Brand";v="24", "{brand_last}";v="{v}"'
    return {"ua": ua, "browser": browser, "version": v,
            "os": "Windows" if "Windows" in os_str else "macOS",
            "sec_ch_ua": sec_ch_ua}


def build_headers(base_url: str, profile: dict, kind: str = "page",
                  referer: str | None = None) -> dict:
    """Header realistis yang konsisten dengan UA sesi (Accept-Language id-ID, dll).

    kind="page" -> navigasi dokumen (Accept HTML, Sec-Fetch-Site none/same-origin).
    kind="xhr"  -> fetch JSON ala halaman (Accept JSON, Sec-Fetch-Site cross-site).
    """
    host = urlsplit(base_url).netloc
    is_xhr = kind == "xhr"
    headers = {
        "User-Agent": profile["ua"],
        "Accept": ("application/json, text/plain, */*" if is_xhr else
                   "text/html,application/xhtml+xml,application/xml;q=0.9,"
                   "image/avif,image/webp,*/*;q=0.8"),
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        "Accept-Encoding": "gzip, deflate, br" if _HAS_BROTLI else "gzip, deflate",
        "Referer": referer or f"https://{host}/",
        "Sec-Fetch-Dest": "empty" if is_xhr else "document",
        "Sec-Fetch-Mode": "cors" if is_xhr else "navigate",
        "Sec-Fetch-Site": "cross-site" if is_xhr else (
            "same-origin" if referer and urlsplit(referer).netloc == host else "none"),
        "Connection": "keep-alive",
    }
    if not is_xhr:
        headers["Sec-Fetch-User"] = "?1"
        headers["Upgrade-Insecure-Requests"] = "1"
    if profile["sec_ch_ua"]:
        headers["Sec-Ch-Ua"] = profile["sec_ch_ua"]
        headers["Sec-Ch-Ua-Mobile"] = "?0"
        headers["Sec-Ch-Ua-Platform"] = '"' + profile["os"] + '"'
    return headers


# --------------------------------------------------------------------------- #
# 2. Proxy pool (opsional) -- rotasi round-robin + blacklist dengan skor
# --------------------------------------------------------------------------- #

class ProxyPool:
    """Proxy dirotasi round-robin; yang gagal diturunkan skornya (max 3x fail).

    Format item: http://host:port atau http://user:pass@host:port
    """

    MAX_FAILS = 3

    def __init__(self, proxies: list[str]):
        self._items = [{"url": p.strip(), "fails": 0} for p in proxies if p.strip()]
        self._i = -1

    def __bool__(self):
        return bool(self._items)

    def __len__(self):
        return len(self._items)

    def next(self) -> dict | None:
        """Proxy berikutnya yang masih sehat, atau None bila pool kosong."""
        if not self._items:
            return None
        healthy = [p for p in self._items if p["fails"] < self.MAX_FAILS]
        if not healthy:  # semua pernah gagal: beri kesempatan lagi (cool-down)
            for p in self._items:
                p["fails"] = 0
            healthy = list(self._items)
        self._i = (self._i + 1) % len(healthy)
        url = healthy[self._i]["url"]
        return {"http": url, "https": url}

    def report_failure(self, proxies: dict | None):
        if not proxies:
            return
        url = proxies.get("http")
        for p in self._items:
            if p["url"] == url:
                p["fails"] += 1


# --------------------------------------------------------------------------- #
# 3. Jeda acak + exponential backoff (inti anti-429)
# --------------------------------------------------------------------------- #

def human_delay(rng: random.Random, lo: float = 3.0, hi: float = 9.0) -> float:
    """Jeda acak ~3-9 detik: jitter 0.85-1.25x + 5% micro-break 10-25 detik.

    Hasil bisa sedikit di luar [lo, hi] -- justru itu yang menghindarkan pola
    dari delay seragam mekanis. lo=hi=0 (mode test) selalu menghasilkan 0.
    """
    base = rng.uniform(lo, hi)
    base *= rng.uniform(0.85, 1.25)
    if base >= 1.0 and rng.random() < 0.05:  # sesekali jeda "manusiawi"
        base += rng.uniform(10, 25)
    return base


class Fetcher:
    """Wrapper requests: jeda acak, backoff, rotasi identitas, proxy, robots.txt."""

    RETRY_STATUS = {429, 500, 502, 503, 504}

    def __init__(self, proxy_pool: ProxyPool | None = None, max_retries: int = 4,
                 delay_lo: float = 3.0, delay_hi: float = 9.0, timeout: float = 30.0,
                 respect_robots: bool = True, rng: random.Random | None = None,
                 verbose: bool = True, session_factory=None):
        self.pool = proxy_pool if proxy_pool is not None else ProxyPool([])
        self.max_retries = max_retries
        self.delay_lo = delay_lo
        self.delay_hi = delay_hi
        self.timeout = timeout
        self.respect_robots = respect_robots
        self.rng = rng if rng is not None else random.Random()
        self.verbose = verbose
        self.sleeper = time.sleep  # bisa di-stub di test
        self.session_factory = session_factory or requests.Session
        self.profile = build_session_profile(self.rng)
        self.session = self.session_factory()
        self._robots: dict[str, object] = {}
        self.requests_made = 0

    # -- logging -------------------------------------------------------------

    def log(self, msg: str):
        if self.verbose:
            ts = datetime.datetime.now().strftime("%H:%M:%S")
            print(f"[{ts}] {msg}", flush=True)

    # -- identitas sesi --------------------------------------------------------

    def new_session(self, reason: str = ""):
        """Identitas baru: UA dirotasi + koneksi TCP segar (ala browser baru)."""
        try:
            self.session.close()
        except Exception:
            pass
        self.profile = build_session_profile(self.rng)
        self.session = self.session_factory()
        if reason and self.verbose:
            self.log(f"  sesi baru ({reason}): {self.profile['browser']}/"
                     f"{self.profile['os']} v{self.profile['version']}")

    # -- robots.txt ----------------------------------------------------------

    def robots_allowed(self, url: str) -> bool:
        if not self.respect_robots:
            return True
        sp = urlsplit(url)
        base = f"{sp.scheme}://{sp.netloc}"
        if base not in self._robots:
            self._robots[base] = self._fetch_robots(base)
        entry = self._robots[base]
        if entry is None:            # robots.txt tidak ada / 4xx -> bebas
            return True
        if isinstance(entry, str):   # 5xx -> disallow-all (konservatif)
            return False
        return entry.can_fetch("*", url)

    def _fetch_robots(self, base: str):
        """Ambil robots.txt sekali per host. Return RobotFileParser | None | 'disallow-all'."""
        rp = urllib.robotparser.RobotFileParser()
        try:
            resp = self.session.get(base + "/robots.txt", timeout=10,
                                    headers={"User-Agent": self.profile["ua"]})
        except requests.RequestException as exc:
            self.log(f"  robots.txt {base} tak terjangkau ({type(exc).__name__}) -> diizinkan")
            return None
        if 200 <= resp.status_code < 300:
            rp.parse(resp.text.splitlines())
            self.log(f"  robots.txt {base} dimuat")
            return rp
        if 400 <= resp.status_code < 500:
            return None
        self.log(f"  robots.txt {base} HTTP {resp.status_code} -> dianggap disallow-all")
        return "disallow-all"

    # -- transport -------------------------------------------------------------

    def get(self, url: str, kind: str = "page", referer: str | None = None) -> requests.Response:
        """GET dengan semua lapisan anti-ban. Raise RuntimeError bila gagal total."""
        if not self.robots_allowed(url):
            raise PermissionError(f"robots.txt melarang: {url}")
        last_err = ""
        for attempt in range(1, self.max_retries + 1):
            if attempt > 1:
                self.new_session(reason="retry: identitas baru")
            proxies = self.pool.next()
            headers = build_headers(url, self.profile, kind=kind, referer=referer)
            self._polite_wait()
            self.requests_made += 1
            try:
                resp = self.session.get(url, headers=headers, proxies=proxies,
                                        timeout=self.timeout)
            except (requests.Timeout, requests.ConnectionError, socket.timeout) as exc:
                last_err = f"{type(exc).__name__}: {exc}"
                wait = self._backoff(attempt)
                self.log(f"  {type(exc).__name__} (attempt {attempt}/{self.max_retries}) "
                         f"-> backoff {wait:.1f}s")
                self.pool.report_failure(proxies)
                continue
            if 200 <= resp.status_code < 300:
                return resp
            if resp.status_code in self.RETRY_STATUS:
                wait = self._backoff(attempt, resp.headers.get("Retry-After"))
                self.log(f"  HTTP {resp.status_code} (attempt {attempt}/{self.max_retries}) "
                         f"-> backoff {wait:.1f}s")
                self.pool.report_failure(proxies)
                continue
            raise RuntimeError(f"HTTP {resp.status_code} untuk {url}")
        raise RuntimeError(f"gagal setelah {self.max_retries} attempt: {last_err or url}")

    def _polite_wait(self):
        d = human_delay(self.rng, self.delay_lo, self.delay_hi)
        self.log(f"  jeda acak {d:.1f}s")
        self.sleeper(d)

    def _backoff(self, attempt: int, retry_after: str | None = None) -> float:
        """Exponential backoff + jitter (4/8/16/32s, cap 60); hormati Retry-After."""
        base = min(60.0, (2 ** attempt) * 2.0)
        wait = base * self.rng.uniform(0.8, 1.3)
        if retry_after:
            try:
                wait = max(wait, float(retry_after))
            except (TypeError, ValueError):
                pass  # Retry-After HTTP-date: abaikan, pakai backoff biasa
        self.sleeper(wait)
        return wait


# --------------------------------------------------------------------------- #
# 4. Helper umum
# --------------------------------------------------------------------------- #

_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
           "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def iso_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def parse_iso(value) -> int | None:
    """ISO datetime -> epoch ms, atau None."""
    if not value:
        return None
    try:
        t = datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=datetime.timezone.utc)
    return int(t.timestamp() * 1000)


def age_days(iso, now_ms: int) -> int | None:
    t = parse_iso(iso)
    return None if t is None else max(0, (now_ms - t) // 86_400_000)


def day_mon(iso) -> str:
    """'16 Sep' dari ISO (UTC, sama seperti dayMon() di kalibrr.js)."""
    t = parse_iso(iso)
    if t is None:
        return ""
    d = datetime.datetime.fromtimestamp(t / 1000, datetime.timezone.utc)
    return f"{d.day} {_MONTHS[d.month - 1]}"


def idr(n) -> str:
    """Gaya dealls.js: 'Rp5.500.000' (tanpa spasi)."""
    return "Rp" + f"{int(round(n)):,}".replace(",", ".")


def rupiah(n) -> str:
    """Gaya glints.js: 'Rp 5.500.000'."""
    return "Rp " + f"{int(round(n)):,}".replace(",", ".")


def money(n) -> str:
    """Gaya kalibrr.js: 'Rp\\u00a05.500.000' (non-breaking space)."""
    return "Rp\u00a0" + f"{int(round(n)):,}".replace(",", ".")


def strip_html(h) -> str:
    """Padanan stripHtml() di adapters/*.js."""
    if h is None:
        return ""
    h = str(h)
    h = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", h, flags=re.I)
    h = re.sub(r"<br\s*/?>", " ", h, flags=re.I)
    h = re.sub(r"</(p|li|ul|ol|div|h[1-6]|tr|td|table|section)>", " ", h, flags=re.I)
    h = re.sub(r"<[^>]*>", " ", h)
    h = (h.replace("&nbsp;", " ").replace("&#160;", " ")
          .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
          .replace("&quot;", '"').replace("&#39;", "'").replace("&apos;", "'")
          .replace("&rsquo;", "'").replace("&lsquo;", "'")
          .replace("&ldquo;", '"').replace("&rdquo;", '"')
          .replace("&mdash;", "-").replace("&ndash;", "-").replace("&hellip;", "..."))
    return re.sub(r"\s+", " ", h).strip()


def slugify(s) -> str:
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", str(s or "").lower()))


def next_data(soup: BeautifulSoup):
    """props.pageProps dari <script id="__NEXT_DATA__">, atau None."""
    el = soup.find("script", id="__NEXT_DATA__")
    if not el:
        return None
    try:
        return (json.loads(el.get_text() or "").get("props") or {}).get("pageProps")
    except (json.JSONDecodeError, AttributeError):
        return None


# --------------------------------------------------------------------------- #
# 5. Portal adapters -- grammar URL + mapping field identik dgn adapters/*.js
# --------------------------------------------------------------------------- #

class DeallsAdapter:
    """API publik api.sejutacita.id di belakang dealls.com (lihat dealls.js).

    Lokasi tidak didukung URL explore (dokumentasi di dealls.js); q.loc hanya
    untuk pelaporan. Pagination nyata via API page/totalPages (--max-pages).
    """
    platform = "dealls"
    API = "https://api.sejutacita.id/v1/explore-job/job"
    JOB_API = "https://api.sejutacita.id/v1/job-portal/job/"
    LIMIT = 50
    EMPLOYMENT_LABELS = {"fullTime": "Penuh waktu", "contract": "Kontrak",
                         "partTime": "Paruh waktu", "internship": "Magang",
                         "freelance": "Freelance"}
    WORKPLACE_LABELS = {"onSite": "On-site", "remote": "Remote", "hybrid": "Hybrid"}

    def __init__(self, fetcher: Fetcher):
        self.fetcher = fetcher

    def _spec(self, q: dict, page: int) -> dict:
        return {"page": page, "limit": self.LIMIT, "sortParam": "mostRelevant",
                "sortBy": "asc", "boostTheBoostedJob": "true", "published": "true",
                "status": "active", "search": str(q.get("kw") or "")}

    def build_url(self, q: dict) -> str:
        return "https://dealls.com/loker?" + urlencode({"search": str(q.get("kw") or "")},
                                                       quote_via=quote)

    def scrape(self, q: dict, max_pages: int = 1, skip_details: bool = False) -> list[dict]:
        listing_url = self.build_url(q)
        self.fetcher.log(f"[{self.platform}] {listing_url}")
        cards: list[dict] = []
        seen: set[str] = set()
        now_ms = int(time.time() * 1000)
        page = 1
        while page <= max_pages:
            resp = self.fetcher.get(self.API + "?" + urlencode(self._spec(q, page), quote_via=quote),
                                    kind="xhr", referer=listing_url)
            try:
                data = (resp.json() or {}).get("data") or {}
            except ValueError as exc:
                raise RuntimeError(f"dealls API bukan JSON ({listing_url})") from exc
            docs = data.get("docs") or []
            if not docs:
                break
            total_pages = int(data.get("totalPages") or 1)
            for doc in docs:
                card = self._card(doc, now_ms)
                if card and card["url"] not in seen:
                    seen.add(card["url"])
                    cards.append(card)
            if page >= max(total_pages, 1):
                break
            page += 1
        if not skip_details:
            self._hydrate_details(cards)
        return cards

    def _card(self, doc: dict, now_ms: int) -> dict | None:
        if not isinstance(doc, dict):
            return None
        title = str(doc.get("role") or "").strip()
        slug = str(doc.get("slug") or "").strip()
        comp = doc.get("company") if isinstance(doc.get("company"), dict) else {}
        company_slug = str(comp.get("slug") or "")
        url = ("https://dealls.com/loker/" + slug + ("~" + company_slug if company_slug else "")) if slug else ""
        if not title or not url:
            return None
        sr_raw = doc.get("salaryRange")
        sr = (sr_raw if isinstance(sr_raw, dict)
              and isinstance(sr_raw.get("start"), (int, float))
              and isinstance(sr_raw.get("end"), (int, float)) else None)
        posted_at = str(doc.get("publishedAt") or "")
        age = age_days(posted_at, now_ms)
        emp = (doc.get("employmentTypes") or [""])[0] if isinstance(doc.get("employmentTypes"), list) else ""
        wp = str(doc.get("workplaceType") or "")
        city = doc.get("city") if isinstance(doc.get("city"), dict) else {}
        skills = [str((s or {}).get("name") or "") for s in (doc.get("skills") or []) if isinstance(s, dict)]
        return {
            "title": title,
            "company": str(comp.get("name") or ""),
            "url": url,
            "loc": str(city.get("name") or ""),
            "salary": (idr(sr["start"]) + " – " + idr(sr["end"])[2:]) if sr else "",
            "salaryRange": sr,
            "date": "" if age is None else f"{age} days ago",
            "postedAt": posted_at,
            "postedAgeDays": age,
            "employmentType": self.EMPLOYMENT_LABELS.get(emp, emp),
            "workplaceType": self.WORKPLACE_LABELS.get(wp, wp),
            "skills": [s for s in skills if s],
            "id": str(doc.get("id") or ""),
            "closed": str(doc.get("status") or "active") != "active",
            "externalPlatformApplyUrl": doc.get("externalPlatformApplyUrl") or None,
            "lastActivelyHiringAt": doc.get("lastActivelyHiringAt") or None,
        }

    def _hydrate_details(self, cards: list[dict]):
        """Deskripsi per lowongan (best-effort), tetap dengan jeda acak penuh."""
        for card in cards:
            if not card.get("id"):
                continue
            try:
                resp = self.fetcher.get(self.JOB_API + quote(str(card["id"]), safe=""),
                                        kind="xhr", referer="https://dealls.com/loker")
                result = ((resp.json() or {}).get("data") or {}).get("result") or {}
            except (RuntimeError, ValueError):
                continue  # detail best-effort; card tetap sah dengan title/url
            dt = (strip_html(result.get("requirements")) + " \n"
                  + strip_html(result.get("responsibilities"))).strip()
            if not dt:
                continue
            card["detailedText"] = dt[:2500]
            flat = re.sub(r"\s+", " ", dt).strip()
            prefix = (card["employmentType"] + " · " + card["workplaceType"] + " · "
                      + card["loc"] + " · " + (card["salary"] or "Tidak Ditampilkan") + " ")
            tail = (" | Skills: " + ", ".join(card["skills"])) if card["skills"] else ""
            card["text"] = (prefix + "| " + flat[:220] + tail)[:400]


class GlintsAdapter:
    """Glints explore via payload Next.js __NEXT_DATA__ (lihat glints.js).

    Halaman pertama saja (30 job): tidak ada kontrol "Load more" yang terbukti
    menambah card -- keputusan yang sama dengan adapter JS (maxPages=1).
    """
    platform = "glints"
    ORIGIN = "https://glints.com"
    GEO_IDS = {
        "jakarta selatan": "078b37b2-e791-4739-958e-c29192e5df3e",
        "jakarta timur": "3d6ac5e8-f12d-40cd-823d-44597402ea3b",
        "jakarta": "78d63064-78a1-4577-8516-036a6c5e903e",
    }

    def __init__(self, fetcher: Fetcher):
        self.fetcher = fetcher

    @staticmethod
    def _plus(s) -> str:
        # glintsPlus(): encodeURIComponent lalu %20 -> "+"
        return quote(str(s or "").strip()).replace("%20", "+")

    @staticmethod
    def _text(v) -> str:
        if v is None:
            return ""
        if isinstance(v, str):
            return v.strip()
        if isinstance(v, dict):
            return str(v.get("formattedName") or v.get("name") or "").strip()
        return ""

    @staticmethod
    def _slug(s) -> str:
        s = unicodedata.normalize("NFKD", str(s or ""))
        s = "".join(c for c in s if not unicodedata.combining(c))
        return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", s.lower()))

    def build_url(self, q: dict) -> str:
        parts = ["keyword=" + self._plus(q.get("kw")), "country=ID"]
        loc = str(q.get("loc") or "").strip()
        if loc:
            parts.append("locationName=" + self._plus(loc))
        geo = self.GEO_IDS.get(loc.lower())
        if geo:
            parts.append("filterLocationIds=" + geo)
        return self.ORIGIN + "/id/opportunities/jobs/explore?" + "&".join(parts)

    def scrape(self, q: dict, max_pages: int = 1, skip_details: bool = False) -> list[dict]:
        url = self.build_url(q)
        self.fetcher.log(f"[{self.platform}] {url}")
        resp = self.fetcher.get(url, kind="page")
        soup = BeautifulSoup(resp.content, "html.parser")
        pp = next_data(soup)
        jobs = ((pp or {}).get("initialJobs") or {}).get("jobsInPage") or []
        now_ms = int(time.time() * 1000)
        # Slug kanonik hanya ada di anchor DOM (dilihat dari glints.js).
        slug_by_id: dict[str, str] = {}
        for a in soup.select('a[href*="/opportunities/jobs/"]'):
            seg = (a.get("href") or "").split("/opportunities/jobs/")[-1]
            parts = seg.split("?")[0].split("#")[0].split("/")
            if len(parts) == 2 and parts[0] and len(parts[1]) == 36:
                slug_by_id[parts[1]] = parts[0]
        cards = []
        for job in jobs:
            card = self._card(job, slug_by_id.get(str(job.get("id") or "")), now_ms)
            if card:
                cards.append(card)
        return cards

    def _card(self, job, dom_slug: str | None, now_ms: int) -> dict | None:
        if not isinstance(job, dict):
            return None
        title = str(job.get("title") or "").strip()
        job_id = str(job.get("id") or "").strip()
        if not title or not job_id:
            return None
        slug = self._slug(dom_slug or "") or self._slug(title) or "job"
        url = f"{self.ORIGIN}/id/opportunities/jobs/{slug}/{job_id}"
        co = job.get("company") if isinstance(job.get("company"), dict) else {}
        company = self._text(co.get("name") or co.get("brandName"))
        industry = self._text(co.get("industry")) if isinstance(co.get("industry"), dict) else ""
        hjc = job.get("hierarchicalJobCategory")
        category = self._text(hjc) if isinstance(hjc, dict) else ""
        skills = []
        for s in (job.get("skills") or []):
            if isinstance(s, dict):
                sk = s.get("skill")
                nm = self._text(sk) if isinstance(sk, dict) else (str(sk).strip() if isinstance(sk, str) else "")
            elif isinstance(s, str):
                nm = s.strip()
            else:
                nm = ""
            if nm:
                skills.append(nm)
        show_salary = job.get("shouldShowSalary") is not False
        salaries = [s for s in (job.get("salaries") or []) if isinstance(s, dict)]

        def amount(salaries_list, key):
            vals = [int(s[key]) for s in salaries_list
                    if show_salary and isinstance(s.get(key), (int, float)) and s[key]]
            return min(vals) if key == "minAmount" and vals else (max(vals) if vals else None)

        salary_min = amount(salaries, "minAmount")
        salary_max = amount(salaries, "maxAmount")
        basic = next((s for s in salaries if s.get("salaryType") == "BASIC"),
                     salaries[0] if salaries else {})
        salary_mode = str(basic.get("salaryMode") or "") if show_salary else ""
        if salary_min and salary_max and salary_min != salary_max:
            salary = rupiah(salary_min) + " – " + rupiah(salary_max)
        elif salary_max or salary_min:
            salary = rupiah(salary_max or salary_min)
        else:
            salary = ""
        posted_at = str(job.get("createdAt") or job.get("updatedAt") or "").strip()
        age = age_days(posted_at, now_ms)
        date = "" if age is None else ("Hari ini" if age == 0 else f"{age} hari yang lalu")
        place = job.get("location") if isinstance(job.get("location"), dict) else {}
        parents = [p for p in (place.get("parents") or []) if p]
        district = self._text(job.get("citySubDivision")) or self._text(place)
        city_parent = next((p for p in parents
                            if isinstance(p, dict) and p.get("administrativeLevelName") == "City"),
                           parents[0] if parents else None)
        city = self._text(job.get("city")) or (self._text(city_parent) if city_parent else "")
        loc_parts = [p for p in (district, city if city != district else "") if p]
        if not loc_parts:
            country = self._text(job.get("country"))
            if country:
                loc_parts.append(country)
        exp_min = job.get("minYearsOfExperience") if isinstance(job.get("minYearsOfExperience"), (int, float)) else None
        exp_max = job.get("maxYearsOfExperience") if isinstance(job.get("maxYearsOfExperience"), (int, float)) else None
        if exp_min is None and exp_max is None:
            exp_text = ""
        else:  # format identik dengan glintsCard: "3–5 tahun" / "3– tahun" / "–5 tahun"
            exp_text = (f"{'' if exp_min is None else int(exp_min)}"
                        f"\u2013{'' if exp_max is None else int(exp_max)} tahun")
        job_type = str(job.get("type") or "").strip()
        text = " | ".join(p for p in [title, company, ", ".join(loc_parts), salary,
                                      job_type, exp_text, ", ".join(skills)] if p)
        return {
            "title": title, "url": url, "id": job_id, "company": company,
            "loc": ", ".join(loc_parts), "salary": salary,
            "salary_min": salary_min, "salary_max": salary_max, "salary_mode": salary_mode,
            "date": date, "posted_at": posted_at, "posted_age_days": age,
            "text": text, "skills": skills, "category": category, "industry": industry,
            "education": str(job.get("educationLevel") or "").strip(),
            "exp_min": exp_min, "exp_max": exp_max, "job_type": job_type,
            "work_arrangement": str(job.get("workArrangementOption") or "").strip(),
            "source": str(job.get("source") or "").strip(),
        }


class KalibrrAdapter:
    """Kalibrr /home/te/<kw>[-jakarta] via __NEXT_DATA__ (lihat kalibrr.js).

    Halaman pertama saja (15 job): adapter JS tidak punya loadMore terverifikasi.
    """
    platform = "kalibrr"
    BASE = "https://www.kalibrr.com"

    def __init__(self, fetcher: Fetcher):
        self.fetcher = fetcher

    def build_url(self, q: dict) -> str:
        kw = slugify(q.get("kw"))
        loc = str(q.get("loc") or "")
        tail = kw + "-jakarta" if re.search(r"jakarta", loc, re.I) else kw
        if not tail:
            raise ValueError("kalibrr buildUrl: keyword kosong")
        return self.BASE + "/home/te/" + tail

    def scrape(self, q: dict, max_pages: int = 1, skip_details: bool = False) -> list[dict]:
        url = self.build_url(q)
        self.fetcher.log(f"[{self.platform}] {url}")
        resp = self.fetcher.get(url, kind="page", referer=self.BASE + "/")
        soup = BeautifulSoup(resp.content, "html.parser")
        pp = next_data(soup)
        jobs = (pp or {}).get("jobs") or []
        now_ms = int(time.time() * 1000)
        cards, seen = [], set()
        for j in jobs:
            card = self._card(j, now_ms)
            if card and card["url"] not in seen:
                seen.add(card["url"])
                cards.append(card)
        return cards

    def _card(self, j, now_ms: int) -> dict | None:
        if not isinstance(j, dict) or not j.get("name") or not j.get("id"):
            return None
        comp = j.get("company") if isinstance(j.get("company"), dict) else {}
        comp_info = j.get("companyInfo") if isinstance(j.get("companyInfo"), dict) else {}
        ccode = comp.get("code") or comp_info.get("code") or ""
        slug = str(j.get("slug") or "") or slugify(j["name"])
        if not ccode or not slug:
            return None
        addr = (j.get("googleLocation") or {}).get("addressComponents") or {}
        addr = addr if isinstance(addr, dict) else {}
        loc = ", ".join(str(x) for x in (addr.get("city"), addr.get("country")) if x)
        sal = self._salary(j)
        date_parts = []
        if j.get("esRecruiterLastSeen"):
            rel = self._rel(j["esRecruiterLastSeen"], now_ms)
            if rel:
                date_parts.append("Rekruter terakhir aktif " + rel)
        elif j.get("activationDate"):
            rel = self._rel(j["activationDate"], now_ms)
            if rel:
                date_parts.append("Posted " + rel)
        if j.get("applicationEndDate"):
            dm = day_mon(j["applicationEndDate"])
            if dm:
                date_parts.append("Apply before " + dm)
        text = re.sub(r"\s+", " ", " ".join(
            x for x in (strip_html(j.get("description")),
                        strip_html(j.get("qualifications"))) if x)).strip()
        skills = []
        for s in (j.get("jobSdsSkills") or []):
            nm = ((s or {}).get("sdsSkill") or {}).get("name") if isinstance(s, dict) else None
            if nm and nm not in skills:
                skills.append(nm)
        card = {
            "title": str(j["name"]).strip(),
            "url": f"{self.BASE}/c/{ccode}/jobs/{j['id']}/{slug}",
            "company": comp.get("name") or j.get("companyName") or "",
            "loc": loc, "salary": sal["salary"], "date": " | ".join(date_parts),
            "text": text, "id": j["id"], "job_type": str(j.get("tenure") or ""),
            "work_arrangement": ("Remote" if j.get("isWorkFromHome")
                                 else ("Hybrid" if j.get("isHybrid") else "On-site")),
            "industry": comp_info.get("industry") or comp.get("industry") or "",
            "category": str(j.get("function") or ""),
            "source": "kalibrr",
        }
        if skills:  # seperti kalibrr.js: key hanya ada saat non-kosong
            card["skills"] = skills
        if sal["min"] is not None and sal["max"] is not None:
            card["salary_min"] = round(min(sal["min"], sal["max"]))
            card["salary_max"] = round(max(sal["min"], sal["max"]))
        elif sal["min"] is not None:
            card["salary_min"] = round(sal["min"])
        elif sal["max"] is not None:
            card["salary_max"] = round(sal["max"])
        age = age_days(j.get("activationDate") or j.get("createdAt"), now_ms)
        if age is not None:
            card["posted_age_days"] = age
        return card

    @staticmethod
    def _salary(j: dict) -> dict:
        min_s = j.get("baseSalary") if isinstance(j.get("baseSalary"), (int, float)) and j.get("baseSalary") > 0 else None
        max_s = j.get("maximumSalary") if isinstance(j.get("maximumSalary"), (int, float)) and j.get("maximumSalary") > 0 else None
        if j.get("salaryShown") is False or (min_s is None and max_s is None):
            return {"salary": "Gaji Tidak Diumumkan", "min": None, "max": None}
        iv = str(j.get("salaryInterval") or "").lower()
        if not iv:
            sfx = ""
        else:  # intervalSuffix() di kalibrr.js: prefix-match
            sfx = ({"month": " / bulan", "year": " / tahun", "day": " / hari",
                    "hour": " / jam"}.get(iv[:5].split()[0] if iv[:5].split() else iv[:5], None))
            if sfx is None:
                for k, v in (("month", " / bulan"), ("year", " / tahun"),
                             ("day", " / hari"), ("hour", " / jam")):
                    if iv.startswith(k):
                        sfx = v
                        break
                else:
                    sfx = f" / {iv}"
        if min_s is not None and max_s is not None:
            return {"salary": f"{money(min_s)} - {money(max_s)}{sfx}", "min": min_s, "max": max_s}
        if min_s is not None:
            return {"salary": f"Dari {money(min_s)}{sfx}", "min": min_s, "max": None}
        return {"salary": f"Hingga {money(max_s)}{sfx}", "min": None, "max": max_s}

    @staticmethod
    def _rel(iso, now_ms) -> str:
        """relTime() di kalibrr.js."""
        t = parse_iso(iso)
        if t is None:
            return ""
        m = round((now_ms - t) / 60000)
        if m < 1:
            return "just now"
        if m < 60:
            return f"{m} minute{'s' if m != 1 else ''} ago"
        h = round(m / 60)
        if h < 24:
            return f"{h} hour{'s' if h != 1 else ''} ago"
        d = round(h / 24)
        return f"{d} day{'s' if d != 1 else ''} ago"


ADAPTERS = {cls.platform: cls for cls in (DeallsAdapter, GlintsAdapter, KalibrrAdapter)}


# --------------------------------------------------------------------------- #
# 6. Query plan (dari profile.json, semantik sama dgn profile_lib.queries_for)
# --------------------------------------------------------------------------- #

def queries_from_profile(profile: dict, platform: str) -> list[dict]:
    cfg = (profile.get("queries") or {}).get(platform) or {}
    keywords = [k for k in (cfg.get("keywords") or []) if k]
    locations = cfg.get("locations") or []
    out = []
    for kw in keywords:
        for loc in locations:
            if isinstance(loc, dict):
                loc = loc.get("name") or ""
            out.append({"kw": kw, "loc": loc})
    return out


# --------------------------------------------------------------------------- #
# 7. Checkpointing -- merge JSON + CSV berkala, penulisan atomik
# --------------------------------------------------------------------------- #

def page_key(p: dict) -> tuple:
    return (p.get("kw") or "", p.get("loc") or "", p.get("url") or "")


def load_pages(path: str) -> list[dict]:
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    return d if isinstance(d, list) else []


def merge_pages(old: list[dict], new_pages: list[dict]) -> list[dict]:
    """Gabungkan halaman baru; halaman dengan (kw, loc, url) sama diganti hasil
    scrape terbaru, jadi file mentah tetap segar tanpa menumpuk duplikat."""
    pages = list(old)
    index = {page_key(p): i for i, p in enumerate(pages)}
    for p in new_pages:
        k = page_key(p)
        if k in index:
            pages[index[k]] = p
        else:
            index[k] = len(pages)
            pages.append(p)
    return pages


def atomic_write(path: str, data: str):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(data)
    os.replace(tmp, path)


def save_json(path: str, pages: list[dict]):
    atomic_write(path, json.dumps(pages, ensure_ascii=False, indent=1, default=str) + "\n")


CSV_FIELDS = ["platform", "kw", "loc", "title", "company", "url", "loc_card",
              "salary", "date", "posted_age_days", "employment_type", "skills", "text"]


def save_csv(path: str, pages: list[dict]):
    """Checkpoint CSV (mudah dibaca manusia/Excel) dari seluruh halaman tersimpan."""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        w.writeheader()
        for page in pages:
            for c in page.get("cards") or []:
                w.writerow({
                    "platform": page.get("platform") or "",
                    "kw": page.get("kw") or "",
                    "loc": page.get("loc") or "",
                    "title": c.get("title") or "",
                    "company": c.get("company") or "",
                    "url": c.get("url") or "",
                    "loc_card": c.get("loc") or "",
                    "salary": c.get("salary") or "",
                    "date": c.get("date") or "",
                    "posted_age_days": c.get("posted_age_days", c.get("postedAgeDays", "")),
                    "employment_type": c.get("employment_type") or c.get("employmentType") or "",
                    "skills": "; ".join(c.get("skills") or []),
                    "text": c.get("text") or c.get("detailedText") or "",
                })
    os.replace(tmp, path)


# --------------------------------------------------------------------------- #
# 8. Driver
# --------------------------------------------------------------------------- #

def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Anti-ban scraper job portal Indonesia -> raw/{platform}.json",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--platform", choices=PLATFORMS, action="append",
                    help="portal (boleh diulang); default: semua yang didukung")
    ap.add_argument("--queries-file", metavar="FILE",
                    help='JSON {"platform": [{"kw": "...", "loc": "..."}]} untuk override profile.json')
    ap.add_argument("--max-queries", type=int, default=None, help="batasi jumlah query (smoke test)")
    ap.add_argument("--max-pages", type=int, default=1,
                    help="halaman per query (hanya dealls: page API)")
    ap.add_argument("--skip-details", action="store_true",
                    help="dealls: lewati hydration deskripsi per lowongan (lebih cepat & hemat request)")
    ap.add_argument("--proxies-file", metavar="FILE",
                    help="file daftar proxy (satu per baris, # = komentar)")
    ap.add_argument("--delay-lo", type=float, default=3.0, help="jeda acak minimum (detik)")
    ap.add_argument("--delay-hi", type=float, default=9.0, help="jeda acak maksimum (detik)")
    ap.add_argument("--max-retries", type=int, default=4, help="attempt maksimum per URL")
    ap.add_argument("--timeout", type=float, default=30.0, help="timeout HTTP per request (detik)")
    ap.add_argument("--no-robots", action="store_true", help="lewati robots.txt (tidak disarankan)")
    ap.add_argument("--csv-out", default=os.path.join(RAW_DIR, "_checkpoint_scraper.csv"))
    ap.add_argument("--raw-dir", default=RAW_DIR)
    ap.add_argument("--profile", default=PROFILE_PATH)
    ap.add_argument("-q", "--quiet", action="store_true")
    args = ap.parse_args(argv)

    if args.delay_lo > args.delay_hi:
        args.delay_lo, args.delay_hi = args.delay_hi, args.delay_lo

    fetcher = Fetcher(delay_lo=args.delay_lo, delay_hi=args.delay_hi,
                      max_retries=args.max_retries, timeout=args.timeout,
                      respect_robots=not args.no_robots, verbose=not args.quiet)
    if args.proxies_file:
        with open(args.proxies_file, encoding="utf-8") as f:
            fetcher.pool = ProxyPool([ln.strip() for ln in f
                                      if ln.strip() and not ln.strip().startswith("#")])
        print(f"[proxy] {len(fetcher.pool)} proxy dimuat")

    requested = args.platform or list(SUPPORTED)
    for p in requested:
        if p in UNSUPPORTED:
            print(f"[skip] {p}: {UNSUPPORTED[p]}")
    platforms = [p for p in requested if p in SUPPORTED]
    if not platforms:
        print("Tidak ada platform yang didukung untuk di-crawl.")
        return 1

    profile = {}
    if os.path.exists(args.profile):
        with open(args.profile, encoding="utf-8") as f:
            profile = json.load(f)
    override = {}
    if args.queries_file:
        with open(args.queries_file, encoding="utf-8") as f:
            override = json.load(f)

    os.makedirs(args.raw_dir, exist_ok=True)
    totals = []
    interrupted = False
    for platform in platforms:
        queries = override.get(platform) or queries_from_profile(profile, platform)
        if args.max_queries:
            queries = queries[:args.max_queries]
        if not queries:
            print(f"\n[{platform}] tidak ada query (profile.queries kosong?) -- lewati")
            continue
        adapter = ADAPTERS[platform](fetcher)
        raw_path = os.path.join(args.raw_dir, f"{platform}.json")
        old_pages = load_pages(raw_path)
        new_pages: list[dict] = []
        n_cards, failures = 0, 0
        print(f"\n=== {platform}: {len(queries)} query ===")
        for i, q in enumerate(queries, 1):
            fetcher.new_session(reason=f"query {i}/{len(queries)}")
            print(f"\n[{platform}] query {i}/{len(queries)}: "
                  f"kw={q.get('kw')!r} loc={q.get('loc') or '-'!r}")
            try:
                cards = adapter.scrape(q, max_pages=args.max_pages,
                                       skip_details=args.skip_details)
            except KeyboardInterrupt:
                print("  [berhenti] checkpoint tetap tersimpan")
                interrupted = True
                break
            except PermissionError as exc:
                print(f"  [robots] {exc} -- query dilewati")
                failures += 1
                continue
            except (RuntimeError, ValueError) as exc:
                print(f"  [gagal] {exc} -- lanjut ke query berikutnya")
                failures += 1
                continue
            except Exception as exc:  # tak terduga: jangan matikan seluruh run
                print(f"  [error tak terduga] {type(exc).__name__}: {exc} -- query dilewati")
                failures += 1
                continue
            page = {"kw": q.get("kw") or "", "loc": q.get("loc") or "", "tpr": "",
                    "url": adapter.build_url(q), "n": len(cards), "cards": cards,
                    "platform": platform, "scraped_at": iso_now(),
                    "scraper": "scrape_portals.py"}
            new_pages.append(page)
            n_cards += len(cards)
            merged = merge_pages(old_pages, new_pages)  # checkpoint tiap query
            save_json(raw_path, merged)
            save_csv(args.csv_out, merged)
            print(f"  {len(cards)} card -> checkpoint {platform}.json "
                  f"({len(merged)} halaman tersimpan)")
        if failures:
            print(f"[{platform}] selesai dengan {failures} query gagal")
        totals.append((platform, n_cards, failures))

    print("\n=== ringkasan ===")
    for platform, n, failures in totals:
        print(f"  {platform}: {n} card baru, {failures} query gagal")
    if interrupted:
        print("\nDihentikan oleh pengguna; checkpoint sudah aman.")
        return 130
    return 0


if __name__ == "__main__":
    sys.exit(main())
