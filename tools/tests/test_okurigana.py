import random
import unittest
from unittest import mock

from tools.audit_data import audit
from tools.build_data import (
    ALT_PAIRS, CAP_X3, _KebSet, build_items, jlpt_kanji_levels, lexicon, okurigana_class,
    okurigana_index, variant_groups, verb_kebs,
)
from tools.okurigana import (
    KYOYO_FORMS, align, could_spell, is_okurigana_keb, kanji_readings, later_start_ok,
    okurigana_candidates, okurigana_distractors, okurigana_siblings, okurigana_tails,
    okurigana_well_formed, sounds_like, split_runs,
)
from tools.tests.test_build import E, ENTRIES, JLPT, K, KANJI, by_id

# Extra fixtures (kept out of test_build's tables so its seeded expectations stay put).
KANJI2 = dict(KANJI)
for k in [
    K("食", 2, 31, 184, ["しょく", "じき"], ["たべる", "くう"], ["eat"],
      kun_display=["た（べる）", "く（う）"], jlpt=4),
    K("少", 2, 30, 42, ["しょう"], ["すくない", "すこし"], ["few"],
      kun_display=["すく（ない）", "すこ（し）"], jlpt=4),
    K("美", 3, 40, 123, ["び", "み"], ["うつくしい"], ["beauty"],
      kun_display=["うつく（しい）"], jlpt=3),
    K("明", 2, 44, 72, ["めい", "みょう"], ["あかり", "あきらか", "あける"], ["bright"],
      kun_display=["あ（かり）", "あき（らか）", "あ（ける）"], jlpt=4),
    K("申", 3, 31, 102, ["しん"], ["もうす"], ["say"], kun_display=["もう（す）"], jlpt=2),
    K("込", 8, 25, 162, [], ["こむ"], ["crowded"], kun_display=["こ（む）"], jlpt=2),
    K("大", 1, 34, 37, ["だい", "たい"], ["おおきい"], ["big"], kun_display=["おお（きい）"],
      jlpt=4),
    K("恐", 8, 22, 61, ["きょう"], ["おそれる", "おそろしい"], ["fear"],
      kun_display=["おそ（れる）", "おそ（ろしい）"], jlpt=2),
    K("閉", 6, 42, 169, ["へい"], ["しめる", "しまる", "とじる"], ["shut"],
      kun_display=["し（める）", "し（まる）", "と（じる）"], jlpt=3),
    K("鳴", 2, 44, 196, ["めい"], ["なく", "なる", "ならす"], ["cry"],
      kun_display=["な（く）", "な（る）", "な（らす）"], jlpt=3),
    K("奥", 8, 17, 37, ["おう"], ["おく"], ["interior"], jlpt=3),
    K("気", 1, 21, 84, ["き", "け"], [], ["spirit"], jlpt=4),
    K("休", 1, 21, 9, ["きゅう"], ["やすむ"], ["rest"], kun_display=["やす（む）"], jlpt=4),
]:
    KANJI2[k["literal"]] = k
V1, V5, ADJ = ("v1",), ("v5k",), ("adj-i",)
ENTRIES2 = ENTRIES + [
    E(30, ["食べる"], ["たべる"], ["to eat"], pri=["ichi1"], pos=V1),
    E(31, ["少ない", "少い"], ["すくない"], ["few"], pri=["ichi1"], pos=ADJ),
    E(32, ["美しい"], ["うつくしい"], ["beautiful"], pri=["ichi1"], pos=ADJ),
    E(33, ["明らか"], ["あきらか"], ["obvious"], pri=["ichi1"], pos=("adj-na",)),
    E(34, ["申し込む"], ["もうしこむ"], ["to apply"], pri=["ichi1"], pos=V5),
    E(35, ["食う"], ["くう"], ["to eat (rough)"], pos=("v5u",)),
    E(36, ["大食い"], ["おおぐい"], ["gluttony"], pri=["ichi1"], pos=("n",)),  # not JLPT
    E(37, ["恐ろしい"], ["おそろしい"], ["terrible"], pri=["ichi1"], pos=ADJ),
    E(38, ["閉める"], ["しめる"], ["to close"], pri=["ichi1"], pos=V1),
    E(39, ["閉まる"], ["しまる"], ["to be closed"], pri=["ichi1"], pos=("v5r",)),
    E(40, ["鳴く"], ["なく"], ["to cry"], pri=["ichi1"], pos=V5),
    E(41, ["鳴らす"], ["ならす"], ["to ring"], pri=["ichi1"], pos=("v5s",)),
    E(42, ["奥さん"], ["おくさん"], ["wife"], pri=["ichi1"], pos=("n",)),
    E(43, ["気をつける"], ["きをつける"], ["to be careful"], pri=["ichi1"], pos=("exp", "v1")),
    E(44, ["休み"], ["やすみ"], ["rest"], pri=["ichi1"], pos=("n",)),
    E(45, ["休む"], ["やすむ"], ["to rest"], pri=["ichi1"], pos=("v5m",)),
    E(46, ["居らっしゃる"], ["いらっしゃる"], ["to come"], pos=("v5aru",),
      ke_inf={"居らっしゃる": ["sK"]}),
]
JLPT2 = {**JLPT, 30: 5, 31: 5, 32: 4, 33: 3, 34: 2, 37: 3, 38: 5, 40: 4, 42: 5, 43: 5,
         44: 5, 45: 5, 46: 5}


def ctx():
    rbk, _, kebs = lexicon(ENTRIES2)
    known = kanji_readings(KANJI2, rbk, okurigana_index(rbk))
    return (rbk, _KebSet(kebs, variant_groups(KANJI2, ALT_PAIRS)), known,
            okurigana_siblings(rbk), okurigana_tails(kebs))


def distr(keb, reading, cls, seed=3):
    rbk, real, known, sib, tails = ctx()
    return okurigana_distractors(keb, reading, real, known, rbk, random.Random(seed), cls,
                                 sib, tails)


class OkuriganaUnitTest(unittest.TestCase):
    def test_shapes(self):
        self.assertTrue(is_okurigana_keb("食べる"))
        self.assertTrue(is_okurigana_keb("申し込む"))
        self.assertFalse(is_okurigana_keb("先生"))
        self.assertFalse(is_okurigana_keb("お茶"))
        self.assertEqual(split_runs("申し込む"), ["申", "し", "込", "む"])

    def test_align_unique(self):
        self.assertEqual(align("食べる", "たべる"), [("K", "食", "た"), ("H", "べる", "べる")])
        self.assertEqual([r for _, _, r in align("申し込む", "もうしこむ")],
                         ["もう", "し", "こ", "む"])
        self.assertIsNone(align("食べる", "のむ"))

    def test_word_class(self):
        verbs = verb_kebs(ENTRIES2)
        cls = {e["kebs"][0]: okurigana_class(e, e["kebs"][0], verbs) for e in ENTRIES2
               if e["kebs"]}
        self.assertEqual(cls["食べる"], "v1")
        self.assertEqual(cls["美しい"], "shii")
        self.assertEqual(cls["少ない"], "adj")
        self.assertEqual(cls["明らか"], "adj")
        self.assertEqual(cls["休み"], "noun")      # derived from 休む
        self.assertIsNone(cls["申し込む"])         # compound: two kanji runs
        self.assertIsNone(cls["奥さん"])           # kana part of a noun, not okurigana
        self.assertIsNone(cls["気をつける"])       # phrase

    def test_later_start_rule(self):
        self.assertTrue(later_start_ok("v1", "べる"))    # 食べる -> 食る (wrong)
        self.assertTrue(later_start_ok("shii", "しい"))  # 正しい -> 正い (wrong)
        self.assertFalse(later_start_ok("adj", "ろしい"))  # 恐しい is 許容
        self.assertFalse(later_start_ok("v", "かす"))      # 動す is 許容
        self.assertFalse(later_start_ok("v1", "まれる"))   # 恵れる is 許容
        first, _ = okurigana_candidates(align("美しい", "うつくしい"), "shii")
        self.assertIn("美くしい", first)
        self.assertIn("美い", first)
        first, _ = okurigana_candidates(align("少ない", "すくない"), "adj")
        self.assertIn("少くない", first)
        self.assertNotIn("少い", first)

    def test_well_formed(self):
        a = align("食べる", "たべる")
        self.assertTrue(okurigana_well_formed(a))
        self.assertFalse(okurigana_well_formed([("K", "食", "た"), ("H", "ゃる", "ゃる")]))
        self.assertFalse(okurigana_well_formed([("K", "食", "た"), ("H", "べっ", "べっ")]))
        self.assertFalse(okurigana_well_formed([("K", "食", "た"), ("H", "るるる", "")]))
        self.assertFalse(okurigana_well_formed([("K", "食", ""), ("H", "たべる", "")]))

    def test_sounds_like(self):
        self.assertTrue(sounds_like("美くしい", "うつくしい"))
        self.assertFalse(sounds_like("美じい", "うつくしい"))
        self.assertTrue(sounds_like("申うし込む", "もうしこむ"))

    def test_could_spell(self):
        rbk, _, known, _, _ = ctx()
        self.assertTrue(could_spell("食べる", "たべる", known, rbk))
        self.assertTrue(could_spell("明きらか", "あきらか", known, rbk))  # 明 reads あ
        self.assertFalse(could_spell("美くしい", "うつくしい", known, rbk))

    def test_distractors_never_valid(self):
        rbk, real, known, _, _ = ctx()
        for keb, reading, cls in [("食べる", "たべる", "v1"), ("少ない", "すくない", "adj"),
                                  ("美しい", "うつくしい", "shii"), ("明らか", "あきらか", "adj"),
                                  ("恐ろしい", "おそろしい", "adj"), ("閉める", "しめる", "v1"),
                                  ("鳴く", "なく", "v")]:
            d = distr(keb, reading, cls)
            self.assertGreaterEqual(len(d), 3, keb)
            self.assertNotIn(keb, d)
            for x in d:
                self.assertNotIn(x, real, (keb, x))
                self.assertNotIn(x, KYOYO_FORMS, (keb, x))
                self.assertFalse(could_spell(x, reading, known, rbk), (keb, x))
        self.assertIn("少くない", distr("少ない", "すくない", "adj"))
        self.assertNotIn("少い", distr("少ない", "すくない", "adj"))   # JMdict keb
        self.assertNotIn("明きらか", distr("明らか", "あきらか", "adj"))
        self.assertIn("食る", distr("食べる", "たべる", "v1"))          # ichidan ending: wrong
        self.assertNotIn("恐しい", distr("恐ろしい", "おそろしい", "adj"))  # 許容
        self.assertNotIn("閉る", distr("閉める", "しめる", "v1"))      # 閉まる's 許容 form
        self.assertNotIn("鳴す", distr("鳴く", "なく", "v"))           # 鳴らす's 許容 form


class OkuriganaBuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # tiny fixture zones: lift the x3 target so every eligible new item fits
        with mock.patch("tools.build_data.TARGET_FACTOR", 1000):
            cls.zones = build_items(KANJI2, ENTRIES2, JLPT2, seed=7)
        cls.base = build_items(KANJI2, ENTRIES2, JLPT2, seed=7, expand=False)
        cls.ids = by_id(cls.zones)

    def test_okurigana_items(self):
        z, it = self.ids["o:31:少ない"]
        self.assertEqual(z, 1)
        self.assertEqual((it["type"], it["prompt"], it["answer"]), ("okurigana", "すくない", "少ない"))
        self.assertEqual(it["hint"], "few")
        self.assertNotIn("少い", it["distractors"])
        self.assertEqual(self.ids["o:32:美しい"][0], 2)
        for bad in ("o:34:申し込む", "o:42:奥さん", "o:43:気をつける", "o:46:居らっしゃる"):
            self.assertNotIn(bad, self.ids)

    def test_search_only_words_dropped(self):
        self.assertNotIn("w:46:居らっしゃる:r", self.ids)
        self.assertNotIn("w:46:居らっしゃる:w", self.ids)

    def test_expansion_only_appends(self):
        for z, items in self.base.items():
            self.assertEqual(self.zones[z][:len(items)], items, z)
            self.assertLessEqual(len(self.zones[z]), max(CAP_X3, len(items)))

    def test_jlpt_kanji_levels_and_items(self):
        levels = jlpt_kanji_levels(ENTRIES2, JLPT2, KANJI2)
        self.assertEqual(levels["少"], 1)   # KANJIDIC old level 4 -> N5
        self.assertEqual(levels["美"], 2)   # 3 -> N4
        self.assertEqual(levels["申"], 4)   # 2 and no N3-or-easier word -> N2
        self.assertEqual(levels["先"], 5)   # no KANJIDIC level -> N1
        z, it = self.ids["k:少:kun"]
        self.assertEqual(z, 1)
        self.assertEqual(it["answer"], "すく（ない）")
        self.assertNotIn("すこ（し）", it["distractors"])

    def test_extra_common_word_one_zone_harder(self):
        # 大食い: ichi1, not JLPT, kanji 大/食 are N5 -> zone 2 (EXTRA_SHIFT)
        self.assertEqual(self.ids["w:36:大食い:r"][0], 2)

    def test_audit_clean(self):
        self.assertEqual(audit(self.zones, KANJI2, ENTRIES2), [])

    def _bad(self, d, answer="少ない", prompt="すくない", hint="few", seq=31):
        return {1: [{"id": f"o:{seq}:{answer}", "type": "okurigana", "prompt": prompt,
                     "answer": answer, "distractors": d, "gloss": "g", "hint": hint}]}

    def test_audit_catches_keb_leak(self):
        v = audit(self._bad(["少い", "少くない", "少ないい"]), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)

    def test_audit_catches_could_spell_leak(self):
        v = audit(self._bad(["明きらか", "明らかか", "明が"], "明らか", "あきらか", "h", 33),
                  KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)

    def test_audit_catches_kyoyo_and_later_start(self):
        v = audit(self._bad(["恐しい", "恐ろしいい", "恐ろじい"], "恐ろしい", "おそろしい", "h", 37),
                  KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit(self._bad(["閉る", "閉めるる", "閉めく"], "閉める", "しめる", "h", 38),
                  KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit(self._bad(["鳴す", "鳴くく", "鳴ぐ"], "鳴く", "なく", "h", 40), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit(self._bad(["表わす", "少くない", "少ないい"]), KANJI2, ENTRIES2)
        self.assertTrue(any("valid answer" in x and "表わす" in x for x in v), v)

    def test_audit_catches_non_okurigana_and_search_only(self):
        v = audit(self._bad(["奥くさん", "奥さんさ", "奥ざん"], "奥さん", "おくさん", "h", 42),
                  KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit({1: [{"id": "w:46:居らっしゃる:r", "type": "reading", "prompt": "居らっしゃる",
                        "answer": "いらっしゃる", "distractors": ["いらしゃる", "いらっしゃるう", "いらっさる"],
                        "gloss": "g"}]}, KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)

    def test_audit_catches_malformed_and_wrong_answer(self):
        v = audit(self._bad(["少ゃない", "少くない", "少ないい"]), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit(self._bad(["美くない", "少くない", "少ないい"]), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)  # kanji changed
        v = audit(self._bad(["少くない", "少ないい", "少なお"], prompt="すこし"), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)
        v = audit(self._bad(["少くない", "少ないい", "少なお"], hint=""), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)


if __name__ == "__main__":
    unittest.main()
