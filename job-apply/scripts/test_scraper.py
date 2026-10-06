"""test_scraper.py -- unit test offline untuk scripts/scrape_portals.py.

Semua jaringan & waktu di-stub: tidak ada HTTP nyata, tidak ada sleep nyata.
Jalankan:  python3 scripts/test_scraper.py
"""
import json
import random
import sys
import tempfile
import unittest
from unittest import mock

import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import scrape_portals as sp


class FakeResponse:
    def __init__(self, status_code=200, text="", content=None, headers=None):
        self.status_code = status_code
        self.text = text
        self.content = content if content is not None else text.encode("utf-8")
        self.headers = headers or {}

    def json(self):
        return json.loads(self.text)


class NoSleepFetcher(sp.Fetcher):
    """Fetcher yang tidak tidur dan tidak menyentuh jaringan."""

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.delays = []

    def _polite_wait(self):
        self.delays.append(sp.human_delay(self.rng, self.delay_lo, self.delay_hi))

    def _backoff(self, attempt, retry_after=None):
        base = min(60.0, (2 ** attempt) * 2.0)
        wait = base * self.rng.uniform(0.8, 1.3)
        if retry_after:
            try:
                wait = max(wait, float(retry_after))
            except (TypeError, ValueError):
                pass
        self.delays.append(wait)
        return wait

    def _fetch_robots(self, base):
        return None  # robots bebas utk semua host di test


def no_robots_fetcher(**kw):
    f = NoSleepFetcher(**kw)
    return f


# --------------------------------------------------------------- helpers ----

def make_soup(jobs_key: str, jobs: list) -> str:
    """HTML Next.js minimal dgn payload __NEXT_DATA__."""
    payload = {"props": {"pageProps": {jobs_key: jobs}}}
    return ("<html><head><script id='__NEXT_DATA__' type='application/json'>"
            + json.dumps(payload) + "</script></head><body></body></html>")


def make_card(**kw):
    base = {"title": "Export Import Staff", "url": "https://example.test/job/1",
            "company": "PT Contoh Logistik", "loc": "Cawang, Jakarta Selatan",
            "date": "3 hari yang lalu", "text": "menangani dokumen ekspor impor",
            "salary": "Rp 8.000.000 - Rp 10.000.000"}
    base.update(kw)
    return base


# ------------------------------------------------------------ delay/backoff --

class TestHumanDelay(unittest.TestCase):
    def test_bounds_mostly_inside_range(self):
        rng = random.Random(42)
        for _ in range(300):
            d = sp.human_delay(rng, 3.0, 9.0)
            self.assertGreaterEqual(d, 3.0 * 0.85)
            self.assertLessEqual(d, 9.0 * 1.25 + 25 + 1e-9)

    def test_zero_range_for_tests(self):
        rng = random.Random(1)
        for _ in range(50):
            self.assertEqual(sp.human_delay(rng, 0.0, 0.0), 0.0)

    def test_not_constant(self):
        rng = random.Random(7)
        vals = {round(sp.human_delay(rng, 3.0, 9.0), 2) for _ in range(50)}
        self.assertGreater(len(vals), 10)  # benar-benar acak


# ------------------------------------------------------------------- fetcher --

class TestFetcher(unittest.TestCase):
    def _fetcher(self, responses):
        f = no_robots_fetcher(max_retries=4, delay_lo=0, delay_hi=0, verbose=False)
        f.session = mock.MagicMock()
        f.session.get.side_effect = responses
        f.session.close = mock.MagicMock()
        # new_session() pada retry harus tetap memakai mock yang sama,
        # bukan requests.Session sungguhan.
        f.session_factory = mock.MagicMock(return_value=f.session)
        return f

    def test_success_first_try(self):
        f = self._fetcher([FakeResponse(200, "ok")])
        resp = f.get("https://x.test/a")
        self.assertEqual(resp.text, "ok")

    def test_backoff_on_429_then_success(self):
        f = self._fetcher([FakeResponse(429, headers={"Retry-After": "0"}),
                           FakeResponse(429), FakeResponse(200, "akhirnya")])
        resp = f.get("https://x.test/a")
        self.assertEqual(resp.text, "akhirnya")
        self.assertEqual(f.session.get.call_count, 3)
        # dua backoff tercatat (429 pertama & kedua)
        self.assertGreaterEqual(len(f.delays), 2)

    def test_backoff_on_503(self):
        f = self._fetcher([FakeResponse(503), FakeResponse(200, "ok")])
        self.assertEqual(f.get("https://x.test/a").text, "ok")

    def test_gives_up_after_max_retries(self):
        f = self._fetcher([FakeResponse(429)] * 4)
        with self.assertRaises(RuntimeError):
            f.get("https://x.test/a")

    def test_non_retry_status_fails_fast(self):
        f = self._fetcher([FakeResponse(404)])
        with self.assertRaises(RuntimeError):
            f.get("https://x.test/a")
        self.assertEqual(f.session.get.call_count, 1)

    def test_timeout_retries_then_recovers(self):
        import requests as _rq
        f = self._fetcher([_rq.Timeout("t"), FakeResponse(200, "ok")])
        self.assertEqual(f.get("https://x.test/a").text, "ok")

    def test_retry_after_respected(self):
        f = self._fetcher([FakeResponse(429, headers={"Retry-After": "7"}),
                           FakeResponse(200, "ok")])
        f.get("https://x.test/a")
        # backoff attempt-1 = 4s*jitter(0.8-1.3) <= 5.2 < 7 -> Retry-After menang
        self.assertIn(7.0, f.delays)
        self.assertEqual(max(f.delays), 7.0)

    def test_rotates_identity_on_retry(self):
        f = self._fetcher([FakeResponse(429, headers={"Retry-After": "0"}),
                           FakeResponse(200, "ok")])
        first = f.profile
        f.get("https://x.test/a")
        # identitas DIJAMIN berubah: setiap get() membuat profil baru dari rng
        self.assertNotEqual((f.profile["ua"], f.profile["browser"]),
                            (first["ua"], first["browser"]))

    def test_user_agent_varies_across_sessions(self):
        rng = random.Random(123)
        uas = {sp.build_session_profile(rng)["ua"] for _ in range(200)}
        self.assertGreater(len(uas), 3)  # >= beberapa kombinasi browser+OS
        for ua in uas:
            self.assertTrue(ua.startswith("Mozilla/5.0"))

    def test_headers_realistic(self):
        profile = sp.build_session_profile(random.Random(5))
        h = sp.build_headers("https://www.kalibrr.com/home/te/exim", profile,
                             referer="https://www.kalibrr.com/")
        self.assertIn("id-ID,id;q=0.9", h["Accept-Language"])
        self.assertEqual(h["Referer"], "https://www.kalibrr.com/")
        self.assertIn(h["Sec-Fetch-Site"], ("same-origin", "none"))
        self.assertTrue(h["User-Agent"].startswith("Mozilla/5.0"))

    def test_proxy_pool_rotation_and_blacklist(self):
        pool = sp.ProxyPool(["http://p1:1", "http://p2:1", "http://p3:1"])
        picked = [pool.next()["http"] for _ in range(6)]
        self.assertEqual(picked, ["http://p1:1", "http://p2:1", "http://p3:1"] * 2)
        # blacklist: p1 gagal 3x -> tidak dipilih lagi sampai reset
        for _ in range(3):
            pool.report_failure({"http": "http://p1:1"})
        picked = [pool.next()["http"] for _ in range(4)]
        self.assertNotIn("http://p1:1", picked[:3])
        # semua gagal -> di-reset (cool-down) daripada mati total
        p = pool.next()
        self.assertIsNotNone(p)

    def test_empty_pool_returns_none(self):
        pool = sp.ProxyPool([])
        self.assertIsNone(pool.next())

    def test_robots_disallow_blocks(self):
        f = no_robots_fetcher(verbose=False)
        f._robots["https://blocked.test"] = "disallow-all"
        with self.assertRaises(PermissionError):
            f.get("https://blocked.test/x")


# ----------------------------------------------------------------- helpers ----

class TestHelpers(unittest.TestCase):
    def test_parse_iso_and_age(self):
        ms = sp.parse_iso("2026-09-10T02:23:38.149Z")
        self.assertIsInstance(ms, int)
        now = ms + 6 * 86_400_000
        self.assertEqual(sp.age_days("2026-09-10T02:23:38.149Z", now), 6)
        self.assertIsNone(sp.age_days("", now))
        self.assertIsNone(sp.parse_iso("bukan-iso"))

    def test_strip_html(self):
        self.assertEqual(sp.strip_html("<p>A&amp;B</p><br/>C"), "A&B C")
        self.assertEqual(sp.strip_html(None), "")

    def test_money_styles(self):
        self.assertEqual(sp.idr(5500000), "Rp5.500.000")          # dealls
        self.assertEqual(sp.rupiah(5500000), "Rp 5.500.000")      # glints
        self.assertEqual(sp.money(5500000), "Rp\u00a05.500.000")  # kalibrr

    def test_slugify(self):
        self.assertEqual(sp.slugify("Export Import"), "export-import")
        self.assertEqual(sp.slugify("  --kepabeanan--  "), "kepabeanan")

    def test_next_data_missing_or_broken(self):
        self.assertIsNone(sp.next_data(sp.BeautifulSoup("<html></html>", "html.parser")))
        broken = "<script id='__NEXT_DATA__'>{bukan json</script>"
        self.assertIsNone(sp.next_data(sp.BeautifulSoup(broken, "html.parser")))

    def test_merge_pages_replaces_same_query(self):
        old = [{"kw": "exim", "loc": "", "url": "u1", "cards": [{"title": "lama"}]}]
        new = [{"kw": "exim", "loc": "", "url": "u1", "cards": [{"title": "baru"}]},
               {"kw": "ppjk", "loc": "", "url": "u2", "cards": []}]
        merged = sp.merge_pages(old, new)
        self.assertEqual(len(merged), 2)
        self.assertEqual(merged[0]["cards"][0]["title"], "baru")

    def test_save_json_and_csv_checkpoint(self):
        with tempfile.TemporaryDirectory() as d:
            pages = [{"kw": "exim", "loc": "Jakarta", "url": "u", "platform": "dealls",
                      "n": 1, "cards": [make_card(url="https://x.test/1")]}]
            jp = os.path.join(d, "p.json")
            cp = os.path.join(d, "p.csv")
            sp.save_json(jp, pages)
            sp.save_csv(cp, pages)
            self.assertEqual(json.load(open(jp))[0]["kw"], "exim")
            lines = open(cp, encoding="utf-8").read().strip().splitlines()
            self.assertEqual(len(lines), 2)  # header + 1 row
            self.assertIn("Export Import Staff", lines[1])
            self.assertFalse(os.path.exists(jp + ".tmp"))
            self.assertFalse(os.path.exists(cp + ".tmp"))


# ------------------------------------------------------------- dealls card ----

class TestDeallsAdapter(unittest.TestCase):
    def setUp(self):
        self.f = no_robots_fetcher(delay_lo=0, delay_hi=0, verbose=False)
        self.a = sp.DeallsAdapter(self.f)

    def test_build_url(self):
        url = self.a.build_url({"kw": "export import"})
        self.assertEqual(url, "https://dealls.com/loker?search=export%20import")

    def test_card_mapping_matches_dealls_js(self):
        doc = {"role": "Import & Export Staff (Surabaya)",
               "slug": "import-and-export-staff-surabaya",
               "company": {"name": "Vectorlabs Indonesia", "slug": "vectorlabscoid"},
               "city": {"name": "Surabaya"},
               "salaryRange": {"start": 5500000, "end": 6000000},
               "publishedAt": "2026-04-27T03:08:26.105Z",
               "employmentTypes": ["fullTime"], "workplaceType": "onSite",
               "skills": [{"name": "Export Import"}, {"name": "SAP / ERP System"}],
               "id": "69eed32abe716300126a3bae", "status": "active"}
        now = sp.parse_iso("2026-09-16T03:08:26.105Z")
        card = self.a._card(doc, now)
        self.assertEqual(card["title"], "Import & Export Staff (Surabaya)")
        self.assertEqual(card["url"],
                         "https://dealls.com/loker/import-and-export-staff-surabaya~vectorlabscoid")
        self.assertEqual(card["company"], "Vectorlabs Indonesia")
        self.assertEqual(card["loc"], "Surabaya")
        # end[2:] menghilangkan "Rp" -> persis output dealls.js & _smoke_dealls.json
        self.assertEqual(card["salary"], "Rp5.500.000 – 6.000.000")
        self.assertEqual(card["employmentType"], "Penuh waktu")
        self.assertEqual(card["workplaceType"], "On-site")
        self.assertEqual(card["postedAgeDays"], 142)
        self.assertEqual(card["skills"], ["Export Import", "SAP / ERP System"])
        self.assertFalse(card["closed"])

    def test_card_without_slug_or_title_is_dropped(self):
        self.assertIsNone(self.a._card({"role": "", "slug": "x"}, 0))
        self.assertIsNone(self.a._card({"role": "T", "slug": ""}, 0))

    def test_scrape_dedupes_and_skips_empty_pages(self):
        docs = [{"role": "A", "slug": "a", "company": {"name": "C", "slug": "c"},
                 "id": "1", "skills": [], "city": {}},
                {"role": "A", "slug": "a", "company": {"name": "C", "slug": "c"},
                 "id": "1", "skills": [], "city": {}}]  # duplikat exact
        body = json.dumps({"data": {"docs": docs, "totalPages": 1, "page": 1}})
        self.f.session.get = mock.MagicMock(return_value=FakeResponse(200, body))
        cards = self.a.scrape({"kw": "exim"}, skip_details=True)
        self.assertEqual(len(cards), 1)

    def test_detail_hydration_failure_is_best_effort(self):
        docs = [{"role": "A", "slug": "a", "company": {"name": "C", "slug": "c"},
                 "id": "1", "skills": [], "city": {}}]
        responses = [FakeResponse(200, json.dumps({"data": {"docs": docs, "totalPages": 1}})),
                     FakeResponse(500)]  # detail gagal
        self.f.session.get = mock.MagicMock(side_effect=responses)
        cards = self.a.scrape({"kw": "exim"}, skip_details=False)
        self.assertEqual(len(cards), 1)
        self.assertNotIn("detailedText", cards[0])


# ------------------------------------------------------------ kalibrr card ----

class TestKalibrrAdapter(unittest.TestCase):
    def setUp(self):
        self.f = no_robots_fetcher(delay_lo=0, delay_hi=0, verbose=False)
        self.a = sp.KalibrrAdapter(self.f)

    def test_build_url_jakarta_vs_nasional(self):
        self.assertEqual(self.a.build_url({"kw": "export import", "loc": "Jakarta"}),
                         "https://www.kalibrr.com/home/te/export-import-jakarta")
        self.assertEqual(self.a.build_url({"kw": "export import", "loc": "Indonesia"}),
                         "https://www.kalibrr.com/home/te/export-import")

    def test_card_mapping_matches_kalibrr_js(self):
        job = {"id": "abc123", "name": "Export Import Staff", "slug": "export-import-staff",
               "company": {"code": "pt-contoh", "name": "PT Contoh Logistik"},
               "companyInfo": {"industry": "Logistik"},
               "googleLocation": {"addressComponents": {"city": "Jakarta Selatan",
                                                        "country": "Indonesia"}},
               "baseSalary": 7000000, "maximumSalary": 9000000, "salaryInterval": "month",
               "description": "<p>Menangani PIB/PEB</p>", "qualifications": "D3/S1",
               "tenure": "Full time", "isHybrid": True,
               "jobSdsSkills": [{"sdsSkill": {"name": "customs"}},
                                {"sdsSkill": {"name": "customs"}}],
               "activationDate": "2026-09-10T00:00:00Z",
               "applicationEndDate": "2026-10-01T00:00:00Z"}
        now = sp.parse_iso("2026-09-16T00:00:00Z")
        card = self.a._card(job, now)
        self.assertEqual(card["url"],
                         "https://www.kalibrr.com/c/pt-contoh/jobs/abc123/export-import-staff")
        self.assertEqual(card["company"], "PT Contoh Logistik")
        self.assertEqual(card["loc"], "Jakarta Selatan, Indonesia")
        self.assertEqual(card["salary"], "Rp\u00a07.000.000 - Rp\u00a09.000.000 / bulan")
        self.assertEqual(card["work_arrangement"], "Hybrid")
        self.assertEqual(card["skills"], ["customs"])  # dedupe
        self.assertEqual(card["posted_age_days"], 6)
        self.assertIn("Apply before 1 Oct", card["date"])
        self.assertIn("PIB/PEB", card["text"])

    def test_salary_hidden(self):
        job = {"id": "x", "name": "N", "slug": "n", "company": {"code": "c", "name": "C"},
               "salaryShown": False, "baseSalary": 5}
        card = self.a._card(job, 0)
        self.assertEqual(card["salary"], "Gaji Tidak Diumumkan")
        self.assertNotIn("salary_min", card)

    def test_scrape_reads_next_data(self):
        job = {"id": "id1", "name": "Staff Exim", "slug": "staff-exim",
               "company": {"code": "co", "name": "Co"}}
        html = make_soup("jobs", [job])
        self.f.session.get = mock.MagicMock(return_value=FakeResponse(200, html))
        cards = self.a.scrape({"kw": "exim", "loc": "Indonesia"})
        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]["url"],
                         "https://www.kalibrr.com/c/co/jobs/id1/staff-exim")


# ------------------------------------------------------------- glints card ----

class TestGlintsAdapter(unittest.TestCase):
    def setUp(self):
        self.f = no_robots_fetcher(delay_lo=0, delay_hi=0, verbose=False)
        self.a = sp.GlintsAdapter(self.f)

    def test_build_url_with_geo_and_plus(self):
        url = self.a.build_url({"kw": "export import", "loc": "Jakarta Selatan"})
        self.assertIn("keyword=export+import", url)
        self.assertIn("country=ID", url)
        self.assertIn("locationName=Jakarta+Selatan", url)
        self.assertIn("filterLocationIds=078b37b2", url)

    def test_build_url_unknown_loc_omits_geo(self):
        url = self.a.build_url({"kw": "exim", "loc": "Bandung"})
        self.assertNotIn("filterLocationIds", url)

    def test_card_mapping_matches_glints_js(self):
        job = {"id": "b" * 36, "title": "Staff Export Import",
               "company": {"name": "PT Exim Jaya", "brandName": "EximJaya",
                           "industry": {"name": "Logistics"}},
               "hierarchicalJobCategory": {"name": "Supply Chain"},
               "skills": [{"skill": {"name": "PIB"}}, {"skill": {"name": "PEB"}}],
               "salaries": [{"minAmount": 7000000, "maxAmount": 9000000,
                             "salaryType": "BASIC", "salaryMode": "MONTHLY"}],
               "shouldShowSalary": True,
               "createdAt": "2026-09-12T00:00:00Z",
               "citySubDivision": {"formattedName": "Cawang"},
               "city": {"name": "Jakarta Selatan"},
               "minYearsOfExperience": 2, "maxYearsOfExperience": 5,
               "type": "full-time", "workArrangementOption": "onsite",
               "educationLevel": "D3", "source": "glints"}
        now = sp.parse_iso("2026-09-16T00:00:00Z")
        card = self.a._card(job, "staff-export-import", now)
        self.assertEqual(card["url"],
                         f"https://glints.com/id/opportunities/jobs/staff-export-import/{'b' * 36}")
        self.assertEqual(card["company"], "PT Exim Jaya")
        self.assertEqual(card["loc"], "Cawang, Jakarta Selatan")
        self.assertEqual(card["salary"], "Rp 7.000.000 – Rp 9.000.000")
        self.assertEqual(card["salary_mode"], "MONTHLY")
        self.assertEqual(card["exp_min"], 2)
        self.assertEqual(card["exp_text"] if "exp_text" in card else "", "")
        self.assertEqual(card["date"], "4 hari yang lalu")
        self.assertEqual(card["skills"], ["PIB", "PEB"])

    def test_title_slug_fallback(self):
        job = {"id": "c" * 36, "title": "Dokumen Ekspor"}
        now = sp.parse_iso("2026-09-16T00:00:00Z")
        card = self.a._card(job, None, now)
        self.assertEqual(card["url"],
                         f"https://glints.com/id/opportunities/jobs/dokumen-ekspor/{'c' * 36}")

    def test_scrape_merges_payload_and_dom_slugs(self):
        job = {"id": "d" * 36, "title": "Staff Exim"}
        html = ("<html><head><script id='__NEXT_DATA__'>" + json.dumps(
            {"props": {"pageProps": {"initialJobs": {"jobsInPage": [job]}}}})
            + "</script></head><body>"
              "<a href='/id/opportunities/jobs/slug-kanonik/" + "d" * 36 + "'>x</a>"
              "</body></html>")
        self.f.session.get = mock.MagicMock(return_value=FakeResponse(200, html))
        cards = self.a.scrape({"kw": "exim", "loc": "Jakarta"})
        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]["url"],
                         f"https://glints.com/id/opportunities/jobs/slug-kanonik/{'d' * 36}")


# ------------------------------------------------------------- query plan -----

class TestQueryPlan(unittest.TestCase):
    def test_expand_kw_x_loc(self):
        profile = {"queries": {"dealls": {"keywords": ["exim", "ppjk"],
                                          "locations": [{"name": "Nasional"}]}}}
        qs = sp.queries_from_profile(profile, "dealls")
        self.assertEqual(qs, [{"kw": "exim", "loc": "Nasional"},
                              {"kw": "ppjk", "loc": "Nasional"}])

    def test_missing_platform_is_empty(self):
        self.assertEqual(sp.queries_from_profile({}, "glints"), [])


# ----------------------------------------------------------------- main() -----

class TestMainFlow(unittest.TestCase):
    def test_main_smoke_with_stubbed_scrape(self):
        """main() end-to-end dgn scrape di-stub: cek checkpoint & ringkasan."""
        with tempfile.TemporaryDirectory() as d:
            raw_dir = os.path.join(d, "raw")
            os.makedirs(raw_dir)
            profile = {"queries": {"dealls": {"keywords": ["exim", "ppjk"],
                                              "locations": ["Nasional"]}}}
            profile_path = os.path.join(d, "profile.json")
            json.dump(profile, open(profile_path, "w"))

            calls = {"n": 0}

            class StubAdapter(sp.DeallsAdapter):
                def scrape(self, q, max_pages=1, skip_details=False):
                    calls["n"] += 1
                    if calls["n"] == 1:
                        return [make_card(url="https://x.test/1")]
                    raise PermissionError("robots.txt melarang")

            with mock.patch.dict(sp.ADAPTERS, {"dealls": StubAdapter}), \
                 mock.patch("scrape_portals.Fetcher", NoSleepFetcher), \
                 mock.patch.object(NoSleepFetcher, "new_session", lambda self, reason="": None):
                rc = sp.main(["--platform", "dealls", "--raw-dir", raw_dir,
                              "--profile", profile_path,
                              "--csv-out", os.path.join(d, "cp.csv"), "-q"])
            self.assertEqual(rc, 0)
            pages = json.load(open(os.path.join(raw_dir, "dealls.json")))
            self.assertEqual(len(pages), 1)
            self.assertEqual(pages[0]["cards"][0]["title"], "Export Import Staff")
            self.assertEqual(pages[0]["n"], 1)
            self.assertEqual(calls["n"], 2)  # query-2 gagal robots, run tetap lanjut


if __name__ == "__main__":
    unittest.main(verbosity=1)
