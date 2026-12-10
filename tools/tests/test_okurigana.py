import random
import unittest

from tools.audit_data import audit
from tools.build_data import (
    ALT_PAIRS, CAP_X3, _KebSet, build_items, jlpt_kanji_levels, lexicon, okurigana_index,
    variant_groups,
)
from tools.okurigana import (
    align, could_spell, is_okurigana_keb, kanji_readings, okurigana_candidates,
    okurigana_distractors, okurigana_well_formed, sounds_like, split_runs,
)
from tools.tests.test_build import E, ENTRIES, JLPT, K, KANJI, by_id

# Extra fixtures (kept out of test_build's tables so its seeded expectations stay put).
KANJI2 = dict(KANJI)
for k in [
    K("食", 2, 31, 184, ["しょく", "じき"], ["たべる", "くう"], ["eat"],
      kun_display=["た（べる）", "く（う）"]),
    K("少", 2, 30, 42, ["しょう"], ["すくない", "すこし"], ["few"],
      kun_display=["すく（ない）", "すこ（し）"]),
    K("美", 3, 40, 123, ["び", "み"], ["うつくしい"], ["beauty"],
      kun_display=["うつく（しい）"]),
    K("明", 2, 44, 72, ["めい", "みょう"], ["あかり", "あきらか", "あける"], ["bright"],
      kun_display=["あ（かり）", "あき（らか）", "あ（ける）"]),
    K("申", 3, 31, 102, ["しん"], ["もうす"], ["say"], kun_display=["もう（す）"]),
    K("込", 8, 25, 162, [], ["こむ"], ["crowded"], kun_display=["こ（む）"]),
    K("大", 1, 34, 37, ["だい", "たい"], ["おおきい"], ["big"], kun_display=["おお（きい）"]),
]:
    KANJI2[k["literal"]] = k
ENTRIES2 = ENTRIES + [
    E(30, ["食べる"], ["たべる"], ["to eat"], pri=["ichi1"]),
    E(31, ["少ない", "少い"], ["すくない"], ["few"], pri=["ichi1"]),
    E(32, ["美しい"], ["うつくしい"], ["beautiful"], pri=["ichi1"]),
    E(33, ["明らか"], ["あきらか"], ["obvious"], pri=["ichi1"]),
    E(34, ["申し込む"], ["もうしこむ"], ["to apply"], pri=["ichi1"]),
    E(35, ["食う"], ["くう"], ["to eat (rough)"]),
    E(36, ["大食い"], ["おおぐい"], ["gluttony"], pri=["news1", "nf10"]),  # not JLPT
]
JLPT2 = {**JLPT, 30: 5, 31: 5, 32: 4, 33: 3, 34: 2}


def ctx():
    rbk, _, kebs = lexicon(ENTRIES2)
    known = kanji_readings(KANJI2, rbk, okurigana_index(rbk))
    return rbk, _KebSet(kebs, variant_groups(KANJI2, ALT_PAIRS)), known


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

    def test_candidates_classic_errors(self):
        first, _ = okurigana_candidates(align("美しい", "うつくしい"))
        self.assertIn("美くしい", first)       # okurigana starts too early
        self.assertIn("美い", first)           # too late
        first, _ = okurigana_candidates(align("少ない", "すくない"))
        self.assertIn("少くない", first)
        self.assertIn("少い", first)           # generated, rejected later (a real keb)
        first, _ = okurigana_candidates(align("申し込む", "もうしこむ"))
        self.assertNotIn("申込む", first)      # a whole compound okurigana is never dropped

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
        rbk, _, known = ctx()
        self.assertTrue(could_spell("食べる", "たべる", known, rbk))
        self.assertTrue(could_spell("明かり", "あかり", known, rbk))
        # 明 reads あ (あ（かり）): 明きらか could read あきらか -> treated as valid
        self.assertTrue(could_spell("明きらか", "あきらか", known, rbk))
        self.assertFalse(could_spell("美くしい", "うつくしい", known, rbk))

    def test_distractors_never_valid(self):
        rbk, real, known = ctx()
        rng = random.Random(3)
        for keb, reading in [("食べる", "たべる"), ("少ない", "すくない"), ("美しい", "うつくしい"),
                             ("明らか", "あきらか"), ("申し込む", "もうしこむ")]:
            d = okurigana_distractors(keb, reading, real, known, rbk, rng)
            self.assertGreaterEqual(len(d), 3, keb)
            self.assertNotIn(keb, d)
            for x in d:
                self.assertNotIn(x, real, (keb, x))
                self.assertFalse(could_spell(x, reading, known, rbk), (keb, x))
            self.assertTrue(any(sounds_like(x, reading) for x in d), (keb, d))
            if keb == "少ない":
                self.assertNotIn("少い", d)   # listed in JMdict: a valid spelling
                self.assertIn("少くない", d)
            if keb == "明らか":
                self.assertNotIn("明きらか", d)

    def test_needs_a_sound_alike_distractor(self):
        rbk, real, known = ctx()
        # 食う (く/う): no boundary shift survives -> no item
        self.assertEqual(okurigana_distractors("食う", "くう", real, known, rbk,
                                               random.Random(1)), [])


class OkuriganaBuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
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
        self.assertEqual(self.ids["o:34:申し込む"][0], 4)

    def test_expansion_only_appends(self):
        for z, items in self.base.items():
            self.assertEqual(self.zones[z][:len(items)], items, z)
            self.assertLessEqual(len(self.zones[z]), max(CAP_X3, len(items)))

    def test_jlpt_kanji_levels_and_items(self):
        levels = jlpt_kanji_levels(ENTRIES2, JLPT2, KANJI2)
        self.assertEqual(levels["少"], 1)
        self.assertEqual(levels["美"], 2)
        self.assertEqual(levels["申"], 4)
        z, it = self.ids["k:少:kun"]
        self.assertEqual(z, 1)
        self.assertEqual(it["answer"], "すく（ない）")
        self.assertNotIn("すこ（し）", it["distractors"])

    def test_extra_common_word(self):
        # 大食い: pri-tagged, not JLPT, every kanji jouyou -> zone of its hardest kanji
        # (食 is N5 -> zone 1; 大 has no JLPT word here, so the word is skipped)
        self.assertNotIn("w:36:大食い:r", self.ids)

    def test_audit_clean(self):
        self.assertEqual(audit(self.zones, KANJI2, ENTRIES2), [])

    def _bad(self, d, answer="少ない", prompt="すくない", hint="few"):
        return {1: [{"id": "o:31:少ない", "type": "okurigana", "prompt": prompt,
                     "answer": answer, "distractors": d, "gloss": "g", "hint": hint}]}

    def test_audit_catches_keb_leak(self):
        v = audit(self._bad(["少い", "少くない", "少ないい"]), KANJI2, ENTRIES2)
        self.assertEqual(len(v), 1, v)

    def test_audit_catches_could_spell_leak(self):
        v = audit({1: [{"id": "o:33:明らか", "type": "okurigana", "prompt": "あきらか",
                        "answer": "明らか", "distractors": ["明きらか", "明らかか", "明が"],
                        "gloss": "g", "hint": "h"}]}, KANJI2, ENTRIES2)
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
