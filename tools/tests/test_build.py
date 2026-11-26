import json
import tempfile
import unittest
from pathlib import Path

import random

from tools.build_data import _select, build, build_items
from tools.audit_data import audit

FIX = Path(__file__).parent / "fixtures"


def K(literal, grade, row, radical, on, kun=(), meanings=("m",), variants=()):
    return {"literal": literal, "grade": grade, "jis_row": row, "radical": radical,
            "on": list(on), "kun": list(kun), "meanings": list(meanings),
            "variants": list(variants)}


def E(seq, kebs, rebs, glosses=("g",), misc=(), pri=()):
    return {"seq": seq, "kebs": list(kebs),
            "rebs": [{"text": r, "restr": []} if isinstance(r, str) else r for r in rebs],
            "glosses": list(glosses), "misc": set(misc), "pri": set(pri)}


KANJI = {k["literal"]: k for k in [
    K("先", 1, 32, 10, ["せん"], ["さき", "まず"]),
    K("千", 1, 32, 24, ["せん"], ["ち"]),
    K("川", 1, 20, 47, ["せん"], ["かわ"]),
    K("線", 2, 33, 120, ["せん"]),
    K("生", 1, 32, 100, ["せい", "しょう"], ["いきる"]),
    K("正", 1, 32, 77, ["せい", "しょう"]),
    K("成", 4, 32, 62, ["せい"]),
    K("坂", 3, 26, 32, ["はん"], ["さか"]),
    K("魚", 2, 21, 195, ["ぎょ"], ["さかな", "うお"]),
    K("酒", 3, 28, 164, ["しゅ"], ["さけ", "さか"]),
    K("国", 2, 25, 31, ["こく"], ["くに"]),
    K("國", None, 52, 31, ["こく"], variants=["国"]),
    K("告", 5, 25, 30, ["こく"], ["つげる"]),
    K("刻", 6, 25, 18, ["こく"], ["きざむ"]),
    K("黒", 2, 25, 203, ["こく"], ["くろ"]),
    K("璧", None, 64, 96, ["へき"], ["たま"], ["sphere"]),
    K("壁", 8, 42, 32, ["へき"], ["かべ"]),
    K("癖", 8, 42, 104, ["へき"], ["くせ"]),
    K("碧", None, 43, 112, ["へき"], ["あお", "みどり"]),
    K("劈", None, 50, 18, ["へき"], ["つんざく"]),
    K("闢", None, 79, 169, ["へき", "びゃく"], ["ひらく"]),
    K("球", 3, 21, 96, ["きゅう"], ["たま"]),
    K("理", 2, 45, 96, ["り"], ["ことわり"]),
    K("現", 5, 24, 96, ["げん"], ["あらわれる"]),
    K("珠", 8, 28, 96, ["しゅ"], ["たま"]),
    K("玩", 8, 20, 96, ["がん"], ["もてあそぶ"]),
    K("完", 4, 20, 40, ["かん"]),
    K("感", 3, 20, 61, ["かん"]),
    K("漢", 3, 20, 85, ["かん"]),
    K("館", 3, 20, 184, ["かん"]),
    K("安", 3, 16, 40, ["あん"], ["やすい"]),
    K("案", 4, 16, 75, ["あん"]),
    K("暗", 3, 16, 72, ["あん"], ["くらい"]),
    K("行", 2, 25, 144, ["あん", "こう"], ["いく"]),
    K("心", 2, 31, 61, ["しん"], ["こころ"]),
    K("新", 2, 31, 69, ["しん"]),
    K("真", 3, 31, 109, ["しん"]),
    K("信", 4, 31, 9, ["しん"]),
    K("立", 1, 46, 117, ["りつ"], ["たつ"]),
    K("命", 3, 44, 30, ["めい", "みょう"], ["いのち"]),
    K("明", 2, 44, 72, ["めい"]),
    K("名", 1, 44, 30, ["めい"]),
    K("鳴", 2, 44, 196, ["めい"]),
]}

ENTRIES = [
    E(1, ["先"], ["さき"], ["ahead"], pri=["ichi1"]),
    E(2, ["先"], ["さっき"], ["a while ago"]),
    E(3, ["坂"], ["さか"]),
    E(4, ["魚"], ["さかな"]),
    E(5, ["酒"], ["さけ"]),
    E(6, ["先生"], ["せんせい"], ["teacher"], pri=["news1"]),
    E(7, ["璧国"], ["へきこく"], ["jewel country"]),
    E(8, ["完璧"], ["かんぺき"], ["perfect"]),
    E(9, ["先ず"], ["まず"], misc=["uk"]),
    E(10, [], ["ああ"]),
    E(11, ["安心立命"], ["あんしんりつめい"], ["peace of mind"], misc=["yoji"]),
    E(13, ["壁国"], ["へきこく"]),
    E(14, ["碧国"], ["へきこく"], ["blue country"]),
    E(15, ["国"], ["くに"]),
    E(16, ["線"], ["せん"]),
]
JLPT = {1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 9: 5, 10: 5, 15: 5, 16: 5}


def by_id(zones):
    return {it["id"]: (z, it) for z, items in zones.items() for it in items}


class BuildItemsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.zones = build_items(KANJI, ENTRIES, JLPT, seed=7)
        cls.ids = by_id(cls.zones)

    def test_union_valid_readings(self):
        z, a = self.ids["w:1:先:r"]
        z2, b = self.ids["w:2:先:r"]
        self.assertEqual((z, z2), (1, 1))
        self.assertEqual(a["answer"], "さき")
        self.assertEqual(b["answer"], "さっき")
        for it in (a, b):
            self.assertNotIn("さき", it["distractors"])
            self.assertNotIn("さっき", it["distractors"])

    def test_single_kanji_excludes_kanjidic_readings(self):
        # せん is in the zone-1 pool (線) and is 先's on-reading in KANJIDIC
        for id_ in ("w:1:先:r", "w:2:先:r"):
            d = self.ids[id_][1]["distractors"]
            for r in ("せん", "まず"):
                self.assertNotIn(r, d)

    def test_skips_uk_and_kana_only(self):
        for id_ in self.ids:
            self.assertFalse(id_.startswith("w:9:") or id_.startswith("w:10:"), id_)

    def test_variant_and_homophone_never_substituted(self):
        z, it = self.ids["w:7:璧国:w"]
        self.assertEqual(z, 7)
        self.assertEqual(it["prompt"], "へきこく")
        self.assertEqual(it["answer"], "璧国")
        self.assertEqual(it["hint"], "jewel country")
        self.assertNotIn("璧國", it["distractors"])   # variant (listed on 國's side only)
        self.assertNotIn("壁国", it["distractors"])   # real homophone
        self.assertNotIn("碧国", it["distractors"])
        self.assertGreaterEqual(len(it["distractors"]), 3)

    def test_tier_substitute_pool(self):
        z, it = self.ids["w:14:碧国:w"]
        self.assertEqual(z, 6)
        for d in it["distractors"]:
            for ch in "璧劈闢國":
                self.assertNotIn(ch, d)
        for zone in range(1, 6):
            for it in self.zones[zone]:
                if it["type"] == "writing":
                    for d in it["distractors"]:
                        for ch in d:
                            if ch in KANJI:
                                self.assertIn(KANJI[ch]["grade"], {1, 2, 3, 4, 5, 6, 8}, d)

    def test_kanji_items(self):
        z, it = self.ids["k:璧:on"]
        self.assertEqual(z, 7)
        self.assertEqual((it["type"], it["prompt"], it["answer"]), ("kanji_on", "璧", "へき"))
        self.assertEqual(it["gloss"], "sphere")
        self.assertNotIn("たま", it["distractors"])
        z, it = self.ids["k:璧:kun"]
        self.assertEqual(it["answer"], "たま")
        self.assertNotIn("へき", it["distractors"])
        self.assertNotIn("たま", it["distractors"])
        for zone, items in self.zones.items():
            if zone < 6:
                self.assertFalse(any(i["type"].startswith("kanji_") for i in items))

    def test_yoji_item(self):
        z, it = self.ids["y:11:安心立命"]
        self.assertEqual(z, 6)
        self.assertEqual(it["type"], "yoji")
        self.assertIn("○", it["prompt"])
        self.assertEqual(it["prompt"].replace("○", it["answer"]), "安心立命")

    def test_format_and_unique_ids(self):
        self.assertEqual(set(self.zones), set(range(8)))
        for zone, items in self.zones.items():
            ids = [it["id"] for it in items]
            self.assertEqual(len(ids), len(set(ids)), zone)
            for it in items:
                d = it["distractors"]
                self.assertTrue(3 <= len(d) <= 8, it)
                self.assertEqual(len(d), len(set(d)))
                self.assertNotIn(it["answer"], d)
                self.assertEqual("hint" in it, it["type"] == "writing", it)
                if it["type"] == "writing":
                    self.assertTrue(it["hint"])

    def test_audit_clean(self):
        self.assertEqual(audit(self.zones, KANJI, ENTRIES), [])

    def test_audit_catches_leak(self):
        bad = {1: [{"id": "w:1:先:r", "type": "reading", "prompt": "先", "answer": "さき",
                    "distractors": ["さっき", "ざき", "さぎ"], "gloss": "g"}]}
        self.assertEqual(len(audit(bad, KANJI, ENTRIES)), 1)

    def test_cap_prefers_pri(self):
        zones = build_items(KANJI, ENTRIES, JLPT, seed=7, cap=2)
        self.assertEqual(len(zones[1]), 2)
        for it in zones[1]:
            seq = int(it["id"].split(":")[1])
            self.assertIn(seq, {1, 6})  # only pri-tagged entries fit

    def test_kanji_share_capped(self):
        zones = build_items(KANJI, ENTRIES, JLPT, seed=7, cap=10)
        for z in (6, 7):
            n = len(zones[z])
            k = sum(it["type"].startswith("kanji_") for it in zones[z])
            self.assertLessEqual(k, 0.4 * n + 1e-9, (z, k, n))

    def test_select_reserves_yoji_share(self):
        def it(i, t):
            return {"id": f"{t}{i}", "type": t}
        cands = [(True, it(i, "reading")) for i in range(30)]
        cands += [(False, it(i, "yoji")) for i in range(10)]
        cands += [(False, it(i, "kanji_on")) for i in range(30)]
        out = _select(cands, random.Random(1), 20)
        types = [x["type"] for x in out]
        self.assertEqual(len(out), 20)
        self.assertEqual(types.count("yoji"), 3)      # 15% of 20 reserved
        self.assertEqual(types.count("kanji_on"), 8)  # 40% of 20
        self.assertEqual(types.count("reading"), 9)

    def test_deterministic(self):
        self.assertEqual(build_items(KANJI, ENTRIES, JLPT, seed=7), self.zones)


class BuildFixturesTest(unittest.TestCase):
    def test_build_on_fixtures(self):
        with tempfile.TemporaryDirectory() as tmp:
            counts = build(FIX, tmp)
            self.assertEqual(set(counts), set(range(8)))
            self.assertGreater(counts[0], 300)
            for z in range(8):
                data = json.loads((Path(tmp) / f"zone{z}.json").read_text(encoding="utf-8"))
                self.assertEqual(data["zone"], z)
                self.assertEqual(len(data["items"]), counts[z])
                for it in data["items"]:
                    d = it["distractors"]
                    self.assertGreaterEqual(len(d), 3)
                    self.assertNotIn(it["answer"], d)
                    self.assertEqual(len(d), len(set(d)))
                    if it["type"] == "writing":
                        self.assertTrue(it["hint"])


if __name__ == "__main__":
    unittest.main()
