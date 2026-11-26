import unittest
from pathlib import Path

from tools.sources import parse_kanjidic, parse_jmdict
from tools.zones import JOUYOU_GRADES, kanji_zone, word_zone

FIX = Path(__file__).parent / "fixtures"


def K(grade, jis_row):
    return {"literal": "x", "grade": grade, "jis_row": jis_row}


class ZonesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.kanji = parse_kanjidic(FIX / "kanjidic2_min.xml")
        cls.entries = {e["kebs"][0]: e for e in parse_jmdict(FIX / "jmdict_min.xml")}

    def zone(self, keb, jlpt=None):
        return word_zone(self.entries[keb], keb, jlpt or {}, self.kanji)

    def test_jouyou_grades(self):
        self.assertEqual(JOUYOU_GRADES, {1, 2, 3, 4, 5, 6, 8})

    def test_kanji_zone(self):
        self.assertIsNone(kanji_zone(K(1, 38)))      # jouyou -> JLPT zones
        self.assertIsNone(kanji_zone(K(8, 64)))      # grade 8 is jouyou too
        self.assertEqual(kanji_zone(K(None, 16)), 6)
        self.assertEqual(kanji_zone(K(None, 47)), 6)
        self.assertEqual(kanji_zone(K(None, 48)), 7)
        self.assertEqual(kanji_zone(K(None, 84)), 7)
        self.assertEqual(kanji_zone(K(9, 26)), 6)    # jinmeiyou follows JIS row
        self.assertEqual(kanji_zone(K(10, 60)), 7)
        self.assertIsNone(kanji_zone(K(None, 1)))    # non-kanji row
        self.assertIsNone(kanji_zone(K(None, 85)))
        self.assertIsNone(kanji_zone(K(None, None)))

    def test_jlpt_word_zone(self):
        # JLPT wins over any rarity; level N -> zone 6 - N
        self.assertEqual(self.zone("完璧", {1590970: 1}), 5)
        self.assertEqual(self.zone("一日", {1576260: 5}), 1)  # N5 -> 1 (even with unlisted kanji)
        self.assertEqual(self.zone("推敲", {1371250: 2}), 4)  # rare kanji, still JLPT zone

    def test_rare_kanji_word_zone(self):
        # 推敲: 推 jouyou(6), 敲 grade None / JIS row 58 -> 7
        self.assertEqual(self.zone("推敲"), 7)
        # 姑息: 息 jouyou(3), 姑 grade None / JIS row 24 -> 6
        self.assertEqual(self.zone("姑息"), 6)

    def test_jouyou_yoji_non_jlpt_zone6(self):
        self.assertEqual(self.zone("安心立命"), 6)
        self.assertEqual(self.zone("安心立命", {1153900: 1}), 5)  # JLPT still wins

    def test_jouyou_plain_non_jlpt_none(self):
        # 璧 is grade 8 (jouyou since 2010), so 完璧 is not a zone 6/7 word
        self.assertIsNone(self.zone("完璧"))

    def test_highest_zone_wins(self):
        kanji = {"甲": K(None, 20), "乙": K(None, 60), "丙": K(1, 30)}
        e = {"seq": 1, "kebs": ["甲乙丙"], "misc": set()}
        self.assertEqual(word_zone(e, "甲乙丙", {}, kanji), 7)

    def test_untestable_kanji_gives_none(self):
        kanji = {"甲": K(None, 20), "乙": K(None, None)}
        e = {"seq": 1, "kebs": [], "misc": {"yoji"}}
        self.assertIsNone(word_zone(e, "甲乙", {}, kanji))   # no JIS row, not jouyou
        self.assertIsNone(word_zone(e, "甲丙", {}, kanji))   # 丙 not in KANJIDIC2

    def test_non_kanji_characters_ignored(self):
        kanji = {"甲": K(None, 20)}
        e = {"seq": 1, "kebs": [], "misc": set()}
        self.assertEqual(word_zone(e, "甲ーあ々ア・", {}, kanji), 6)


if __name__ == "__main__":
    unittest.main()
