"""Leak audit for generated zone data: is any distractor actually a valid answer?

CLI: py -X utf8 -m tools.audit_data   (re-parses raw/, checks web/data/zone*.json)
Exit code 1 if any violation is found.
"""
import json
import sys
from pathlib import Path

from tools.build_data import lexicon, load_raw, reading_valid_set, variant_groups
from tools.kana import HIRAGANA, KATAKANA


def _differs_by_variant(a, b, variants):
    if len(a) != len(b):
        return False
    diff = [(x, y) for x, y in zip(a, b) if x != y]
    return len(diff) == 1 and diff[0][1] in variants.get(diff[0][0], ())


def audit(zones, kanji, entries):
    """Return a list of violation strings (empty = clean)."""
    readings_by_keb, kebs_by_reading, all_kebs = lexicon(entries)
    all_yoji = {k for e in entries if "yoji" in e["misc"] for k in e["kebs"]}
    variants = variant_groups(kanji)
    kana_romaji = {**HIRAGANA, **KATAKANA}
    out = []
    for z, items in sorted(zones.items()):
        ids = set()
        for it in items:
            where = f"zone {z} {it['id']}"
            d = it["distractors"]
            if it["id"] in ids:
                out.append(f"{where}: duplicate id")
            ids.add(it["id"])
            if len(d) < 3:
                out.append(f"{where}: only {len(d)} distractors")
            if len(set(d)) != len(d):
                out.append(f"{where}: duplicate distractors {d}")
            if it["answer"] in d:
                out.append(f"{where}: answer among distractors")
            t = it["type"]
            if t == "reading":
                valid = reading_valid_set(it["prompt"], readings_by_keb, kanji)
                bad = [x for x in d if x in valid]
                if it["answer"] not in readings_by_keb.get(it["prompt"], ()):
                    out.append(f"{where}: answer is not a valid reading of the prompt")
            elif t == "writing":
                bad = [x for x in d if x in kebs_by_reading.get(it["prompt"], ())
                       or x in all_kebs or _differs_by_variant(it["answer"], x, variants)]
                if it["prompt"] not in readings_by_keb.get(it["answer"], ()):
                    out.append(f"{where}: answer is not a valid writing of the prompt")
                if not it.get("hint"):
                    out.append(f"{where}: writing without hint")
            elif t in ("kanji_on", "kanji_kun"):
                k = kanji[it["prompt"]]
                bad = [x for x in d if x in k["on"] or x in k["kun"]]
            elif t == "yoji":
                bad = [x for x in d if it["prompt"].replace("○", x) in all_yoji
                       or it["prompt"].replace("○", x) in all_kebs
                       or x in variants.get(it["answer"], ())]
            elif t == "kana":
                ans = it["answer"]
                if ans in kana_romaji:  # kana answer: no distractor with the same romaji
                    bad = [x for x in d if kana_romaji.get(x) == kana_romaji[ans]]
                else:
                    bad = []
            else:
                bad = []
                out.append(f"{where}: unknown type {t}")
            if bad:
                out.append(f"{where}: valid answer(s) offered as distractors {bad}")
    return out


def main():
    root = Path(__file__).resolve().parent.parent
    kanji, entries, _ = load_raw(root / "raw")
    zones = {}
    for p in sorted((root / "web" / "data").glob("zone*.json")):
        data = json.loads(p.read_text(encoding="utf-8"))
        zones[data["zone"]] = data["items"]
    violations = audit(zones, kanji, entries)
    n = sum(len(v) for v in zones.values())
    print(f"audited {n} items in {len(zones)} zones: {len(violations)} violations")
    for v in violations[:50]:
        print("  " + v)
    return 1 if violations else 0


if __name__ == "__main__":
    sys.exit(main())
