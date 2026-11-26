import random
import unittest

from tools.distractors import (
    reading_mutations, reading_distractors, writing_distractors,
    kanji_reading_distractors, yoji_blank, is_well_formed_reading,
    kanji_display_distractors, strip_okurigana, decoy_mutations, edit_distance,
    MAX_READING_DISTRACTORS,
)

SMALL = "ゃゅょっぁぃぅぇぉ"
VOWELS = "あいうえお"
I_ROW = "きしちにひみりぎじぢびぴ"


def violations(s):
    bad = []
    if not s or s[0] in SMALL or s[0] == "ん":
        bad.append("start")
    if s.endswith("っ"):
        bad.append("end-small-tsu")
    for i, c in enumerate(s):
        nxt = s[i + 1] if i + 1 < len(s) else ""
        if c == "っ" and nxt and (nxt in VOWELS or nxt in "んっ"):
            bad.append("tsu-before-" + nxt)
        if c in "ゃゅょ" and (i == 0 or s[i - 1] not in I_ROW):
            bad.append("youon")
    return bad


class MutationTest(unittest.TestCase):
    def test_mutations_examples(self):
        m = reading_mutations("かんぺき")
        self.assertIn("がんぺき", m)
        self.assertIn("かんべき", m)
        self.assertNotIn("かんぺき", m)

    def test_mutations_well_formed(self):
        for r in ["きょう", "がっこう", "しんぶん", "ちゃ", "いちにち", "かんぺき",
                  "すいこう", "こそく", "ゆうつ", "そご", "りょこう", "しゅっぱつ"]:
            ms = reading_mutations(r)
            self.assertEqual(len(ms), len(set(ms)))
            self.assertNotIn(r, ms)
            for x in ms:
                self.assertEqual(violations(x), [], (r, x))
                self.assertTrue(is_well_formed_reading(x))

    def test_mutation_rules(self):
        m = reading_mutations("きょう")
        self.assertIn("きょ", m)       # delete long vowel
        self.assertIn("ぎょう", m)     # voicing via base
        self.assertIn("きよう", m)     # small -> large
        m = reading_mutations("がくこう")
        self.assertIn("がくっこう", m)  # tsu insertion before k-row
        self.assertIn("がくこ", m)
        m = reading_mutations("がっこう")
        self.assertIn("がこう", m)     # tsu deletion
        m = reading_mutations("せんせい")
        self.assertIn("せんせ", m)     # delete い after e-row
        m = reading_mutations("かんぺき")
        self.assertIn("かんぺいき", m)  # insert い after e-row
        m = reading_mutations("こそく")
        self.assertIn("こうそく", m)    # insert う after o-row
        self.assertIn("きよ", reading_mutations("きょ"))
        self.assertIn("きょ", reading_mutations("きよ"))


class WellFormedTsuTest(unittest.TestCase):
    def test_tsu_before_voiced_or_h_row_rejected(self):
        for s in ["がっごう", "いっば", "かっざ", "あっど", "いっは", "いっふ", "いっびゃ"]:
            self.assertFalse(is_well_formed_reading(s), s)
        for s in ["がっこう", "いっぱい", "しゅっぱつ", "きっぷ", "いった"]:
            self.assertTrue(is_well_formed_reading(s), s)

    def test_tsu_after_n_rejected(self):
        self.assertFalse(is_well_formed_reading("かんっぺき"))

    def test_mutation_tsu_rules(self):
        self.assertNotIn("がっごう", reading_mutations("がっこう"))
        self.assertNotIn("かんっぺき", reading_mutations("かんぺき"))
        self.assertNotIn("こうっこう", reading_mutations("こうこう"))
        self.assertNotIn("せいっかつ", reading_mutations("せいかつ"))
        self.assertIn("がくっこう", reading_mutations("がくこう"))
        self.assertIn("さっき", reading_mutations("さき"))
        for r in ["がっこう", "かんぺき", "こうこう", "せいかつ", "らーめんか"]:
            for m in reading_mutations(r):
                self.assertNotIn("んっ", m)
                self.assertNotIn("ーっ", m)
                self.assertNotIn("うっ", m[1:])
                self.assertNotIn("いっ", m[1:])


class KanjiDisplayTest(unittest.TestCase):
    def test_strip(self):
        self.assertEqual(strip_okurigana("の（む）"), "のむ")
        self.assertEqual(strip_okurigana("たま"), "たま")

    def test_display_distractors_dedupe_and_ban_by_stripped_form(self):
        cands = ["の（む）", "のむ", "か（む）", "かむ", "た（べる）", "あじ", "あじ", "くち"]
        for seed in range(10):
            out = kanji_display_distractors(cands, {"くち"}, random.Random(seed))
            stripped = [strip_okurigana(x) for x in out]
            self.assertEqual(len(stripped), len(set(stripped)))
            self.assertEqual(set(stripped), {"のむ", "かむ", "たべる", "あじ"})
            self.assertIn("の（む）", out)   # first display form wins
            self.assertNotIn("くち", out)
        self.assertEqual(kanji_display_distractors(["あ", "い"], set(), random.Random(1)), [])


class VariantTest(unittest.TestCase):
    def test_writing_skips_variant_substitutes(self):
        kby = {"こく": ["国", "國", "告", "刻", "黒"], "かい": ["会", "回", "界"]}
        variants = {"国": {"國"}, "國": {"国"}}
        for seed in range(10):
            out = writing_distractors("国会", "こっかい", kby, set(), random.Random(seed),
                                      variants=variants)
            self.assertNotIn("國会", out)
            self.assertIn("告会", out)

    def test_yoji_skips_variant_substitutes(self):
        kby = {"こく": ["国", "國", "告", "刻", "黒"]}
        variants = {"國": {"国"}, "国": {"國"}}
        for seed in range(10):
            r = yoji_blank("国二三四", kby, set(), random.Random(seed), variants=variants)
            self.assertEqual(set(r[2]), {"告", "刻", "黒"})


class DistractorTest(unittest.TestCase):
    def test_distractors_exclude_all_valid_readings(self):
        valid = {"いちにち", "ついたち", "いちじつ"}
        pool = ["ついたち", "いちじつ", "いちにち", "いちねん", "にちにち", "ひとひと", "いっにち"]
        out = reading_distractors("いちにち", valid, pool, random.Random(1))
        self.assertNotIn("ついたち", out)
        self.assertNotIn("いちじつ", out)
        self.assertNotIn("いちにち", out)

    def test_choices_unique(self):
        pool = ["かんべき", "かんぺき", "がんぺき", "かんぺい", "かんき", "かんぺき"]
        out = reading_distractors("かんぺき", {"かんぺき"}, pool, random.Random(1))
        self.assertEqual(len(out), len(set(out)))
        self.assertNotIn("かんぺき", out)
        self.assertLessEqual(len(out), MAX_READING_DISTRACTORS)
        self.assertGreaterEqual(len(out), 3)

    def test_pool_fill_prefers_same_first_kana(self):
        pool = ["あいうえ", "いぬ", "ぬる", "ぬの", "さかなや", "のの"]
        out = reading_distractors("ぬ", {"ぬ"}, pool, random.Random(1))  # no mutations
        self.assertEqual(set(out[:2]), {"ぬる", "ぬの"})
        self.assertEqual(set(out[2:]), {"いぬ", "のの"})
        self.assertNotIn("あいうえ", out)  # length differs by more than 1

    def test_pool_ignores_non_hiragana(self):
        pool = ["ぬカ", "ぬー", "ぬる", "ぬの", "ぬに"]
        out = reading_distractors("ぬ", {"ぬ"}, pool, random.Random(1))
        self.assertEqual(set(out), {"ぬる", "ぬの", "ぬに"})

    def test_items_with_few_distractors_dropped(self):
        self.assertEqual(reading_distractors("あ", {"あ"}, ["い", "う"], random.Random(1)), [])
        self.assertEqual(
            writing_distractors("日本", "にほん", {"にち": ["日", "壱"], "ほん": ["本"]},
                                set(), random.Random(1)), [])
        k = {"literal": "a", "on": ["あ"], "kun": []}
        same = [{"literal": "b", "on": ["い"], "kun": ["ろ"]}]
        self.assertEqual(kanji_reading_distractors(k, same, random.Random(1), "on"), [])

    def test_writing_excludes_real_words(self):
        kby = {"すい": ["推", "水", "垂", "炊", "吹"], "こう": ["敲", "高", "校"]}
        on_by = {"推": ["すい"], "敲": ["こう"], "水": ["すい"], "垂": ["すい"],
                 "炊": ["すい"], "吹": ["すい"], "高": ["こう"], "校": ["こう"]}
        allk = {"水敲", "推高"}
        out = writing_distractors("推敲", "すいこう", kby, allk, random.Random(1), on_by)
        self.assertNotIn("水敲", out)
        self.assertNotIn("推高", out)
        self.assertNotIn("推敲", out)
        self.assertIn("垂敲", out)
        self.assertIn("推校", out)
        self.assertEqual(len(out), len(set(out)))

    def test_writing_derives_reverse_map(self):
        kby = {"すい": ["推", "水", "垂", "炊"], "こう": ["敲", "高"]}
        out = writing_distractors("推敲", "すいこう", kby, set(), random.Random(1))
        self.assertEqual(set(out), {"水敲", "垂敲", "炊敲", "推高"})

    def test_kanji_reading_distractors(self):
        k = {"literal": "a", "on": ["あ"], "kun": ["いろ"]}
        same = [{"literal": "b", "on": ["あ", "い"], "kun": ["いろ", "は"]},
                {"literal": "c", "on": ["う", "え"], "kun": ["に", "ほ"]},
                {"literal": "d", "on": ["お"], "kun": []}]
        on = kanji_reading_distractors(k, same, random.Random(1), "on")
        self.assertEqual(set(on), {"い", "う", "え", "お"})
        kun = kanji_reading_distractors(k, same, random.Random(1), "kun")
        self.assertEqual(set(kun), {"は", "に", "ほ"})
        # excludes the other kind's readings of k too
        k2 = {"literal": "a", "on": ["あ"], "kun": ["に", "は"]}
        kun = kanji_reading_distractors(k2, same, random.Random(1), "kun")
        self.assertEqual(kun, [])
        k3 = {"literal": "a", "on": ["い", "う"], "kun": []}
        on = kanji_reading_distractors(k3, same, random.Random(1), "on")
        self.assertEqual(set(on), {"あ", "え", "お"})

    def test_yoji_blank_excludes_other_yoji(self):
        kby = {"いち": ["一", "壱", "市", "位", "易"]}
        allyoji = {"壱二三四", "一期一会"}
        for seed in range(20):
            r = yoji_blank("一二三四", kby, allyoji, random.Random(seed))
            self.assertEqual(r[0], "○二三四")
            self.assertEqual(r[1], "一")
            self.assertNotIn("壱", r[2])
            self.assertEqual(set(r[2]), {"市", "位", "易"})
        self.assertIsNone(yoji_blank("一二三四", {"いち": ["一", "壱", "市"]}, set(),
                                     random.Random(1)))

    def test_deterministic(self):
        pool = ["かんべき", "かんき", "かんぺい", "かんたん", "かんじ", "かんこう", "かみなり"]
        a = reading_distractors("かんぺき", {"かんぺき"}, pool, random.Random(1))
        b = reading_distractors("かんぺき", {"かんぺき"}, pool, random.Random(1))
        self.assertEqual(a, b)
        kby = {"すい": ["推", "水", "垂", "炊", "吹"], "こう": ["敲", "高", "校", "港"]}
        a = writing_distractors("推敲", "すいこう", kby, set(), random.Random(1))
        b = writing_distractors("推敲", "すいこう", kby, set(), random.Random(1))
        self.assertEqual(a, b)
        a = yoji_blank("推敲", kby, set(), random.Random(1))
        b = yoji_blank("推敲", kby, set(), random.Random(1))
        self.assertEqual(a, b)
        k = {"literal": "a", "on": [], "kun": []}
        same = [{"literal": "b", "on": ["い", "う", "え", "お", "か"], "kun": []}]
        a = kanji_reading_distractors(k, same, random.Random(1), "on")
        b = kanji_reading_distractors(k, same, random.Random(1), "on")
        self.assertEqual(a, b)
        self.assertEqual(len(a), 5)


class DecoyTest(unittest.TestCase):
    """Second-order ("decoy-centred") reading distractors: mutations of a decoy B
    (itself one mutation of the answer) that are two edits from the answer."""

    WORDS = ["ひけつ", "かんぺき", "がっこう", "しゅくだい", "きょうと", "せんせい", "はかせ",
             "ちょっと", "べんきょう", "いっぱい", "けいざい", "じょうほう"]

    def test_edit_distance(self):
        self.assertEqual(edit_distance("ひけつ", "ひけつ"), 0)
        self.assertEqual(edit_distance("ひけつ", "ひげつ"), 1)
        self.assertEqual(edit_distance("ひけつ", "ひっけつ"), 1)
        self.assertEqual(edit_distance("ひけつ", "びっけつ"), 2)
        self.assertEqual(edit_distance("", "あい"), 2)

    def test_decoy_mutations_properties(self):
        for w in self.WORDS:
            valid = {w}
            for b in reading_mutations(w):
                out = decoy_mutations(w, b, valid)
                self.assertEqual(len(out), len(set(out)))
                for m in out:
                    self.assertNotEqual(m, w)
                    self.assertNotIn(m, valid)
                    self.assertTrue(is_well_formed_reading(m), m)
                    self.assertEqual(violations(m), [], m)
                    self.assertEqual(edit_distance(m, w), 2, (w, b, m))
                    self.assertEqual(edit_distance(m, b), 1, (w, b, m))
                    self.assertLessEqual(abs(len(m) - len(w)), 1, (w, b, m))
                    self.assertIn(m, reading_mutations(b))

    def test_decoy_mutations_respect_valid_set(self):
        w, b = "ひけつ", "ひげつ"
        out = decoy_mutations(w, b, {w})
        self.assertIn("びげつ", out)
        banned = {w, "びげつ", "ひげっつ"}
        self.assertNotIn("びげつ", decoy_mutations(w, b, banned))
        for m in decoy_mutations(w, b, banned):
            self.assertNotIn(m, banned)

    def test_reading_distractors_contain_a_decoy_family(self):
        for w in self.WORDS:
            valid = {w}
            out = reading_distractors(w, valid, [], random.Random(3))
            self.assertLessEqual(len(out), MAX_READING_DISTRACTORS)
            self.assertEqual(len(out), len(set(out)))
            self.assertNotIn(w, out)
            first = [d for d in out if edit_distance(d, w) == 1]
            second = [d for d in out if edit_distance(d, w) == 2
                      and d not in reading_mutations(w)]
            self.assertGreaterEqual(len(second), 2, (w, out))
            # some first-order decoy is one edit from at least two second-order ones
            self.assertTrue(any(sum(edit_distance(b, s) == 1 for s in second) >= 2
                                for b in first), (w, out))
            for d in out:
                self.assertTrue(is_well_formed_reading(d), d)

    def test_reading_distractors_second_order_never_valid(self):
        w = "ひけつ"
        base = reading_distractors(w, {w}, [], random.Random(5))
        second = [d for d in base if edit_distance(d, w) == 2]
        self.assertTrue(second)
        valid = {w} | set(second)
        out = reading_distractors(w, valid, [], random.Random(5))
        self.assertFalse(set(out) & valid)

    def test_reading_distractors_deterministic(self):
        for w in self.WORDS:
            a = reading_distractors(w, {w}, ["かかし", "ききて"], random.Random(9))
            b = reading_distractors(w, {w}, ["かかし", "ききて"], random.Random(9))
            self.assertEqual(a, b)


if __name__ == "__main__":
    unittest.main()
