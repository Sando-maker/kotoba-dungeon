import unittest
from pathlib import Path

from tools.sources import parse_kanjidic, parse_jmdict, valid_readings, parse_jlpt_csv

FIX = Path(__file__).parent / "fixtures"


class SourcesTest(unittest.TestCase):
    def test_kanjidic_fields(self):
        k = parse_kanjidic(FIX / "kanjidic2_min.xml")
        self.assertGreaterEqual(set(k), {"璧", "日", "鬱"})
        heki = k["璧"]
        self.assertGreaterEqual(heki["jis_row"], 48)  # JIS X 0208 level 2
        self.assertIn("へき", heki["on"])
        self.assertEqual(heki["grade"], 8)  # real KANJIDIC2 has grade 8 for 璧
        self.assertEqual(heki["radical"], 96)
        self.assertEqual(heki["meanings"], ["sphere", "ball"])  # English only
        hi = k["日"]
        self.assertEqual(hi["grade"], 1)
        self.assertEqual(hi["on"], ["にち", "じつ"])
        self.assertEqual(hi["kun"], ["ひ", "び", "ひる", "あかり"])  # cleaned, deduped
        # parallel display form keeps the okurigana boundary
        self.assertEqual(hi["kun_display"], ["ひ", "び", "ひ（る）", "あ（かり）"])
        self.assertEqual(heki["kun_display"], ["たま"])
        self.assertEqual(hi["meanings"], ["day", "sun"])
        self.assertEqual(hi["jis_row"], 38)
        self.assertIsNone(k["鬱"]["jis_row"])  # no jis208 codepoint
        self.assertIsNone(k["鬱"]["grade"])
        self.assertEqual(k["鬱"]["on"], [])

    def test_kanjidic_variants(self):
        k = parse_kanjidic(FIX / "kanjidic2_min.xml")
        self.assertEqual(k["國"]["variants"], ["国"])   # jis208 code resolved
        self.assertEqual(k["學"]["variants"], ["学"])   # ucs hex resolved; unknown jis212 dropped
        self.assertEqual(k["国"]["variants"], [])      # no variant listed on this side
        self.assertEqual(k["日"]["variants"], [])

    def test_jmdict_parse(self):
        entries = parse_jmdict(FIX / "jmdict_min.xml")
        self.assertEqual([e["seq"] for e in entries][:2], [1576260, 1150050])
        e = entries[0]
        self.assertEqual(e["kebs"], ["一日", "１日"])
        self.assertEqual(e["rebs"][3], {"text": "ひとひ", "restr": ["１日"]})
        self.assertEqual(e["glosses"], ["one day", "all day (long)", "the whole day"])
        self.assertEqual(e["misc"], {"uk"})
        self.assertEqual(e["pri"], {"ichi1", "spec1"})

    def test_valid_readings_respects_restr(self):
        e = parse_jmdict(FIX / "jmdict_min.xml")[0]
        self.assertEqual(valid_readings(e, "一日"), {"いちにち", "ついたち", "いちじつ"})
        self.assertIn("ひとひ", valid_readings(e, "１日"))

    def test_yoji_misc(self):
        e = parse_jmdict(FIX / "jmdict_min.xml")[1]
        self.assertIn("yoji", e["misc"])

    def test_jlpt_csv(self):
        # directory of nN.csv files; seq in several levels keeps the easiest (N5 over N4)
        self.assertEqual(
            parse_jlpt_csv(FIX / "jlpt"),
            {1198180: 5, 1381380: 5, 2394370: 5, 2085080: 4, 1565440: 1},
        )
        # explicit list of paths works too
        self.assertEqual(parse_jlpt_csv([FIX / "jlpt" / "n1.csv"]), {1565440: 1})


if __name__ == "__main__":
    unittest.main()
