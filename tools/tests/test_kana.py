import random
import unittest

from tools.kana import HIRAGANA, KATAKANA, LOOKALIKES, zone0_items

BASIC = ("あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ"
         "まみむめもやゆよらりるれろわをん")


def find(items, id_):
    return next(it for it in items if it["id"] == id_)


class KanaTest(unittest.TestCase):
    def test_kana_table_size(self):
        self.assertEqual(len(BASIC), 46)
        for c in BASIC:
            self.assertIn(c, HIRAGANA)
        self.assertGreaterEqual(len(HIRAGANA), 46 + 25 + 33)
        self.assertEqual(len(KATAKANA), len(HIRAGANA))
        self.assertEqual(HIRAGANA["し"], "shi")
        self.assertEqual(HIRAGANA["つ"], "tsu")
        self.assertEqual(HIRAGANA["ふ"], "fu")
        self.assertEqual(HIRAGANA["ん"], "n")
        self.assertEqual(HIRAGANA["ぱ"], "pa")
        self.assertEqual(HIRAGANA["きゃ"], "kya")
        self.assertEqual(HIRAGANA["じゃ"], "ja")
        self.assertEqual(KATAKANA["シ"], "shi")
        self.assertEqual(KATAKANA["キャ"], "kya")

    def test_lookalikes_sets(self):
        flat = set().union(*LOOKALIKES)
        for pair in [{"さ", "ち"}, {"ぬ", "め"}, {"は", "ほ"}, {"シ", "ツ"}, {"ソ", "ン"}]:
            self.assertTrue(any(pair <= s for s in LOOKALIKES), pair)
        self.assertTrue(any({"ク", "ケ", "タ"} <= s for s in LOOKALIKES))
        for c in flat:
            self.assertTrue(c in HIRAGANA or c in KATAKANA, c)

    def test_kana_lookalike_distractors(self):
        items = zone0_items(random.Random(1))
        self.assertIn("chi", find(items, "kana:k2r:さ")["distractors"])
        self.assertIn("me", find(items, "kana:k2r:ぬ")["distractors"])
        self.assertIn("ツ", find(items, "kana:r2k:k:shi")["distractors"])
        self.assertIn("ち", find(items, "kana:r2k:h:sa")["distractors"])
        self.assertIn("ン", find(items, "kana:h2k:そ")["distractors"])

    def test_same_romaji_never_a_distractor(self):
        items = zone0_items(random.Random(1))
        it = find(items, "kana:r2k:h:ji")
        self.assertEqual(it["answer"], "じ")
        self.assertNotIn("ぢ", it["distractors"])
        it = find(items, "kana:r2k:k:zu")
        self.assertNotIn("ヅ", it["distractors"])
        self.assertNotIn("ズ", it["distractors"])
        self.assertNotIn("ji", find(items, "kana:k2r:ぢ")["distractors"])
        self.assertNotIn("ヂ", find(items, "kana:h2k:じ")["distractors"])
        self.assertNotIn("ぢ", find(items, "kana:k2h:ジ")["distractors"])

    def test_zone0_format(self):
        items = zone0_items(random.Random(1))
        self.assertGreater(len(items), 300)
        ids = [it["id"] for it in items]
        self.assertEqual(len(ids), len(set(ids)))
        for it in items:
            self.assertEqual(it["type"], "kana")
            d = it["distractors"]
            self.assertGreaterEqual(len(d), 3, it)
            self.assertLessEqual(len(d), 8)
            self.assertEqual(len(d), len(set(d)))
            self.assertNotIn(it["answer"], d)
            self.assertTrue(it["gloss"])
            self.assertNotIn("hint", it)

    def test_deterministic(self):
        self.assertEqual(zone0_items(random.Random(5)), zone0_items(random.Random(5)))


if __name__ == "__main__":
    unittest.main()
