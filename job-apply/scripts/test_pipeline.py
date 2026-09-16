#!/usr/bin/env python3
"""Regression tests for the listing pipeline.

Each test pins a defect that was actually observed while this pipeline was built,
so a future change that reintroduces one fails here instead of silently corrupting
the deliverable. Every case is a contract the user can observe in listings.csv:

  * a lexicon term that cannot be matched must not match everything
  * non-ASCII requirements (中文) must still exclude a listing
  * "PART_TIME" must be excluded for a full-time candidate (raw text uses "_")
  * a 3-letter token (erp) must not match the middle of an unrelated word
  * two employer-less postings with the same title are two different jobs
  * one job found on two portals becomes one row, with the shortest apply path
  * user status/notes survive a re-run, and a listing that disappears from the
    crawl is kept rather than dropped

Usage: python3 scripts/test_pipeline.py
Stdlib only, no network, no fixtures on disk.
"""
import csv, datetime, json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_listings as bl

PROFILE = {
    "version": 1,
    "status": "confirmed",
    "role": {
        "strong_keywords": ["export", "import", "exim", "ppjk", "pib", "peb"],
        "weak_keywords": ["logistic", "document", "warehouse"],
        "sales_exclusions": ["sales", "marketing"],
        "titles": [], "seniority": {"value": "staff", "source": "derived"},
        "experience_years": {"value": 4, "source": "derived"},
    },
    "geo": {
        "cities": ["jakarta selatan"],
        "suburbs": ["cawang", "pancoran"],
        "other_cities": ["jakarta pusat", "jakarta"],
        "exclude_patterns": ["cikarang", "bekasi", "tangerang"],
        "source": "user",
    },
    "salary": {"min": 7000000, "max": 9000000, "max_reasonable": 12000000,
               "currency": "IDR", "source": "user"},
    "level": {
        "staff": ["staff", "officer", "admin"],
        "supervisor": ["supervisor", "spv"],
        "manager": ["manager", "head"],
    },
    "industry_hints": ["logistik", "freight", "shipping", "ekspedisi"],
    "exclude_terms": {
        "mandarin": ["mandarin", "bahasa mandarin", "中文"],
        "internship": ["internship", "magang"],
        "part-time": ["part time", "part-time"],
    },
    "thresholds": {"min_role_score": 15, "top_n": 2, "fresh_days_good": 14,
                   "fresh_days_ok": 30, "max_required_experience": 5},
}


def card(**kw):
    base = {"title": "Export Import Staff", "url": "https://example.test/job/1",
            "company": "PT Contoh Logistik", "loc": "Cawang, Jakarta Selatan",
            "date": "3 hari yang lalu", "text": "menangani dokumen ekspor impor",
            "salary": "Rp 8.000.000 - Rp 10.000.000"
            }
    base.update(kw)
    return base


def score(c, platform="glints"):
    cfg = bl.cfg_from_profile(PROFILE)
    return bl.score_listing(c, platform, cfg)


def raw_dir(cards_by_platform):
    """Materialize a throwaway raw/ directory in the sweep's on-disk format."""
    d = tempfile.mkdtemp(prefix="pipeline-test-")
    for platform, cards in cards_by_platform.items():
        pages = [{"kw": "export import", "loc": "Jakarta Selatan", "url": "https://x.test",
                  "n": len(cards), "cards": cards}]
        with open(os.path.join(d, f"{platform}.json"), "w") as f:
            json.dump(pages, f)
    return d


class LexiconMatches(unittest.TestCase):
    def test_unmatchable_term_does_not_match_everything(self):
        """A term that folds away to "" must never act as a wildcard."""
        cfg = bl.cfg_from_profile(PROFILE)
        self.assertEqual(bl.norm_terms(["中文"]), [])
        self.assertNotIn("", cfg["exclude_terms"]["part-time"][0][0])
        rec = bl.score_listing(card(), "glints", cfg)
        self.assertEqual(rec["excluded"], [])

    def test_non_ascii_requirement_still_excludes(self):
        """Dropping the empty form must not lose the raw-text match."""
        rec = score(card(title="Chinese Translator 中文商务助理"))
        self.assertIn("mandarin disyaratkan", rec["excluded"])

    def test_underscore_part_time_is_excluded(self):
        """Raw portal text writes PART_TIME, which normalizes to "part time"."""
        rec = score(card(text="Warehouse Staff | PART_TIME | 1-3 tahun"))
        self.assertIn("part-time disyaratkan", rec["excluded"])

    def test_short_token_does_not_match_inside_words(self):
        """`erp` matched "int-erp-reter" before terms were word-anchored."""
        cfg = bl.cfg_from_profile(PROFILE)
        cfg["weak"] = bl.build_matcher(["erp"])
        rec = bl.score_listing(card(title="Bahasa Indonesia English Interpreter",
                                    company="Consultancy", text="translating"), "glints", cfg)
        self.assertEqual(rec["role_score"], 0)
        self.assertLess(rec["role_score"], cfg["min_role"])


class Dedupe(unittest.TestCase):
    def test_employerless_postings_stay_separate(self):
        """Two anonymous postings share a title but are two distinct jobs."""
        cfg, rows = bl.build(PROFILE, raw_dir({
            "jobstreet": [card(company="", url="https://example.test/job/1"),
                          card(company="", url="https://example.test/job/2"),
                          card(company="", url="https://example.test/job/2")],
        }))
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(r["company"] == bl.ANON_COMPANY for r in rows))
        self.assertEqual(sorted(r["dupe_cards"] for r in rows), [1, 2])

    def test_cross_portal_dedupe_prefers_shortest_apply_path(self):
        cfg, rows = bl.build(PROFILE, raw_dir({
            "jobstreet": [card()],
            "glints": [card(url="https://glints.test/job/9")],
        }))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["platform"], "glints")
        self.assertEqual(rows[0]["also_on"], "jobstreet")
        self.assertEqual(rows[0]["dupe_cards"], 2)


class TrackerRoundTrip(unittest.TestCase):
    def setUp(self):
        bl.TODAY = datetime.date(2026, 9, 16)
        self.dir = tempfile.mkdtemp(prefix="tracker-test-")
        self.csv_path = os.path.join(self.dir, "listings.csv")
        self.profile = dict(PROFILE)
        self.profile["thresholds"] = dict(PROFILE["thresholds"], top_n=1)

    def write(self, raw):
        cfg, rows = bl.build(self.profile, raw)
        bl.write_csv(self.csv_path, bl.classify(rows, cfg), "2026-09-16")
        with open(self.csv_path, newline="") as f:
            return list(csv.DictReader(f))

    def read(self):
        with open(self.csv_path, newline="") as f:
            return list(csv.DictReader(f))

    def mutate(self, listing_id, **cols):
        rows = self.read()
        for r in rows:
            if r["listing_id"] == listing_id:
                r.update(cols)
        with open(self.csv_path, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=bl.CSV_COLUMNS)
            w.writeheader()
            w.writerows(rows)

    def test_user_status_survives_and_gone_rows_are_kept(self):
        two = raw_dir({"glints": [card(url="https://example.test/a"),
                                  card(title="Staff Import", url="https://example.test/b")]})
        rows = self.write(two)
        target = rows[0]["listing_id"]
        self.mutate(target, status="applied", notes="sudah kirim 16 Sep",
                    auto_reason="STALE-MUST-BE-REGENERATED")

        # Re-run against a crawl where that listing is gone.
        one = raw_dir({"glints": [card(title="Staff Import", url="https://example.test/b")]})
        cfg, scored = bl.build(self.profile, one)
        bl.write_csv(self.csv_path, bl.classify(scored, cfg), "2026-09-17")
        after = self.read()

        self.assertEqual(len(after), 2, "a tracked listing must not be dropped")
        gone = [r for r in after if r["listing_id"] == target][0]
        self.assertEqual(gone["status"], "applied", "user status must be preserved")
        self.assertEqual(gone["notes"], "sudah kirim 16 Sep")
        self.assertEqual(gone["rank"], "", "a listing that is gone must not claim a rank")
        self.assertEqual(gone["auto_reason"], "sudah tidak muncul di crawl terakhir")
        self.assertEqual(gone["first_seen"], "2026-09-16", "first_seen is sticky")

    def test_auto_reason_is_regenerated_but_notes_are_not(self):
        raw = raw_dir({"glints": [card(url="https://example.test/a")]})
        rows = self.write(raw)
        target = rows[0]["listing_id"]
        self.mutate(target, status="backlog", notes="milik user", auto_reason="basi")
        after = self.write(raw)
        row = [r for r in after if r["listing_id"] == target][0]
        self.assertEqual(row["notes"], "milik user")
        self.assertNotEqual(row["auto_reason"], "basi")
        self.assertEqual(row["last_seen"], "2026-09-16")


if __name__ == "__main__":
    unittest.main(verbosity=2)
