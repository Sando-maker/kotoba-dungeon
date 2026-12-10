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


class KanaStringTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from tools.kana import zone0_string_items
        cls.items = zone0_string_items(random.Random(5))

    def test_hepburn(self):
        from tools.kana import hepburn
        self.assertEqual(hepburn("きって"), "kitte")
        self.assertEqual(hepburn("しゃしん"), "shashin")
        self.assertEqual(hepburn("カー"), "kā")
        self.assertEqual(hepburn("ニュース"), "nyūsu")
        self.assertEqual(hepburn("まっちゃ"), "matcha")

    def test_string_rules(self):
        from tools.kana import string_ok
        self.assertTrue(string_ok("きって"))
        self.assertFalse(string_ok("こう"))          # ō / ou / oo
        self.assertFalse(string_ok("まっちゃ"))      # tch / cch
        self.assertFalse(string_ok("ほんや"))        # n'ya
        self.assertFalse(string_ok("しんぶん"))      # shinbun / shimbun
        self.assertFalse(string_ok("はなぢ"))        # ji = じ / ぢ
        self.assertFalse(string_ok("カー"))          # ー only where allowed
        self.assertTrue(string_ok("カータ", katakana=True, allow_long=True))

    def test_items(self):
        from tools.kana import STRING_PLAN, hepburn, to_hira
        self.assertEqual(len(self.items), sum(n for _, _, n in STRING_PLAN))
        ids = [it["id"] for it in self.items]
        self.assertEqual(len(ids), len(set(ids)))
        single = {it["id"] for it in zone0_items(random.Random(1))}
        self.assertFalse(single & set(ids))
        for it in self.items:
            sub = it["id"].split(":")[1]
            d = it["distractors"]
            self.assertGreaterEqual(len(d), 3)
            self.assertNotIn(it["answer"], d)
            if sub == "k2r":
                self.assertEqual(hepburn(it["prompt"]), it["answer"])
            elif sub == "r2k":
                self.assertEqual(hepburn(it["answer"]), it["prompt"])
                self.assertTrue(all(hepburn(x) != it["prompt"] for x in d))
            else:
                self.assertEqual(to_hira(it["prompt"]), to_hira(it["answer"]))
                self.assertTrue(all(hepburn(x) != hepburn(it["answer"]) for x in d))

    def test_audit_clean_and_catches_conventions(self):
        from tools.audit_data import _kana_violations, romaji_variants
        self.assertIn("sya", romaji_variants("しゃ"))
        self.assertIn("kaa", romaji_variants("カー"))
        self.assertIn("ou", "".join(romaji_variants("こう")))
        for it in self.items:
            self.assertEqual(_kana_violations(it), ([], []), it)
        bad = {"id": "kana:k2r:しかく", "prompt": "しかく", "answer": "shikaku",
               "distractors": ["sikaku", "chikaku", "shigaku"]}
        self.assertEqual(_kana_violations(bad)[1], ["sikaku"])
        bad = {"id": "kana:r2k:h:jika", "prompt": "jika", "answer": "じか",
               "distractors": ["ぢか", "しか", "ちか"]}
        self.assertEqual(_kana_violations(bad)[1], ["ぢか"])
        bad = {"id": "kana:h2k:お", "prompt": "お", "answer": "オ",
               "distractors": ["ヲ", "ア", "ス"]}
        self.assertEqual(_kana_violations(bad)[1], ["ヲ"])

    def test_homophone_kana_filtered(self):
        for it in zone0_items(random.Random(1)):
            for x in it["distractors"]:
                self.assertNotIn({x, it["answer"]}, [{"お", "を"}, {"オ", "ヲ"}, {"o", "wo"}])
