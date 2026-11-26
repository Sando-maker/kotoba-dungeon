"""Leak audit for generated zone data: is any distractor actually a valid answer?

CLI: py -X utf8 -m tools.audit_data   (re-parses raw/, checks web/data/zone*.json)
Exit code 1 if any violation is found.

Deliberately independent of the build's exclusion helpers: every "valid" set is
recomputed here from the parsed sources. Only the ALT_PAIRS data table is shared.
"""
import json
import re
import sys
from pathlib import Path

from tools.build_data import ALT_PAIRS, load_raw
from tools.kana import HIRAGANA, KATAKANA
from tools.sources import valid_readings

_HIRA = "[ぁ-ゖ]+"
_KANJI_DISPLAY = re.compile(f"^{_HIRA}(（{_HIRA}）)?$")


def _strip(s):
    return s.replace("（", "").replace("）", "")


def _equivalence(kanji):
    """kanji -> every kanji reachable through variant links or ALT_PAIRS (BFS)."""
    adj = {}
    for lit, k in kanji.items():
        for v in k.get("variants", ()):
            adj.setdefault(lit, set()).add(v)
            adj.setdefault(v, set()).add(lit)
    for a, b in ALT_PAIRS:
        adj.setdefault(a, set()).add(b)
        adj.setdefault(b, set()).add(a)
    eq = {}
    for start in adj:
        if start in eq:
            continue
        seen, todo = {start}, [start]
        while todo:
            for n in adj.get(todo.pop(), ()):
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        for x in seen:
            eq[x] = seen
    return eq


def audit(zones, kanji, entries):
    """Return a list of violation strings (empty = clean)."""
    readings_by_keb, kebs_by_reading = {}, {}
    for e in entries:
        for keb in e["kebs"]:
            for r in valid_readings(e, keb):
                readings_by_keb.setdefault(keb, set()).add(r)
                kebs_by_reading.setdefault(r, set()).add(keb)
    all_kebs = set(readings_by_keb)
    all_yoji = {k for e in entries if "yoji" in e["misc"] for k in e["kebs"]}
    eq = _equivalence(kanji)
    canon = {x: min(group) for x, group in eq.items()}

    def fold(w):
        return "".join(canon.get(c, c) for c in w)

    folded_kebs = {fold(k) for k in all_kebs}

    # Readings of "one kanji + hiragana" kebs (観せる -> みせる), and their stems (み).
    with_okurigana = {}
    for keb, readings in readings_by_keb.items():
        head, tail = keb[:1], keb[1:]
        if not tail or not re.fullmatch(_HIRA, tail) or re.fullmatch(_HIRA, head):
            continue
        for r in readings:
            with_okurigana.setdefault(head, set()).add(r)
            if r.endswith(tail) and len(r) > len(tail):
                with_okurigana[head].add(r[:-len(tail)])

    def lone_kanji_valid(lit):
        valid = set()
        for x in eq.get(lit, {lit}) | {lit}:
            if x in kanji:
                valid |= set(kanji[x]["on"]) | set(kanji[x]["kun"])
            valid |= readings_by_keb.get(x, set())
            valid |= with_okurigana.get(x, set())
        return valid

    def is_real_word(w):
        return w in all_kebs or fold(w) in folded_kebs

    def same_class(a, b):
        return a == b or b in eq.get(a, ())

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
                valid = set(readings_by_keb.get(it["prompt"], ()))
                if it["answer"] not in valid:
                    out.append(f"{where}: answer is not a valid reading of the prompt")
                if len(it["prompt"]) == 1:
                    valid |= lone_kanji_valid(it["prompt"])
                bad = [x for x in d if x in valid]
            elif t == "writing":
                ans = it["answer"]
                bad = [x for x in d
                       if x in kebs_by_reading.get(it["prompt"], ()) or is_real_word(x)
                       or (len(x) == len(ans) and all(same_class(a, b) for a, b in zip(ans, x)))]
                if it["prompt"] not in readings_by_keb.get(ans, ()):
                    out.append(f"{where}: answer is not a valid writing of the prompt")
                if not it.get("hint"):
                    out.append(f"{where}: writing without hint")
            elif t in ("kanji_on", "kanji_kun"):
                lit = it["prompt"]
                k = kanji.get(lit)
                kind = t[len("kanji_"):]
                shown = [it["answer"]] + d
                malformed = [x for x in shown if not _KANJI_DISPLAY.match(x)
                             or (kind == "on" and "（" in x)]
                if malformed:
                    out.append(f"{where}: non-hiragana / malformed readings {malformed}")
                if k is None or _strip(it["answer"]) not in k[kind]:
                    out.append(f"{where}: answer is not a {kind} reading of {lit}")
                stripped = [_strip(x) for x in d]
                if len(set(stripped)) != len(stripped):
                    out.append(f"{where}: distractors equal after stripping okurigana {d}")
                valid = lone_kanji_valid(lit)
                bad = [x for x in d if _strip(x) in valid]
            elif t == "yoji":
                bad = [x for x in d if it["prompt"].replace("○", x) in all_yoji
                       or is_real_word(it["prompt"].replace("○", x))
                       or same_class(it["answer"], x)]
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
