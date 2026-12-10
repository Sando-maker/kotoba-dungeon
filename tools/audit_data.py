"""Leak audit for generated zone data: is any distractor actually a valid answer?

CLI: py -X utf8 -m tools.audit_data   (re-parses raw/, checks web/data/zone*.json)
Exit code 1 if any violation is found.

Deliberately independent of the build's exclusion helpers: every "valid" set is
recomputed here from the parsed sources. Only the ALT_PAIRS and KYOYO_FORMS data tables
are shared.
"""
import json
import re
import sys
from pathlib import Path

from tools.build_data import ALT_PAIRS, load_raw
from tools.kana import HIRAGANA, KATAKANA
from tools.okurigana import KYOYO_FORMS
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


# ---- kana: every romanisation a learner may legitimately write (audit-owned table) ----
_ROMAJI_ALT = {
    "し": ["shi", "si"], "ち": ["chi", "ti"], "つ": ["tsu", "tu"], "ふ": ["fu", "hu"],
    "じ": ["ji", "zi"], "ぢ": ["ji", "di", "zi", "dji"], "づ": ["zu", "du", "dzu"],
    "を": ["wo", "o"],  # modern を is "o" (revised Hepburn); particle は/へ are not kana spellings
    "しゃ": ["sha", "sya"], "しゅ": ["shu", "syu"], "しょ": ["sho", "syo"],
    "ちゃ": ["cha", "tya", "cya"], "ちゅ": ["chu", "tyu", "cyu"], "ちょ": ["cho", "tyo", "cyo"],
    "じゃ": ["ja", "zya", "jya"], "じゅ": ["ju", "zyu", "jyu"], "じょ": ["jo", "zyo", "jyo"],
    "ん": ["n", "n'", "nn", "m"],
}
_LONG = {"a": ["a", "aa", "ā", "â", "ah"], "i": ["i", "ii", "ī", "î", "ih"],
         "u": ["u", "uu", "ū", "û", "uh"], "e": ["e", "ee", "ē", "ê", "ei", "eh"],
         "o": ["o", "oo", "ō", "ô", "ou", "oh"]}


def _kata2hira(s):
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def romaji_variants(kana, limit=4096):
    """Every romanisation of a kana string under Hepburn (with/without macrons),
    Kunrei/Nihon-shiki, wapuro-style long vowels, n'/m for ん, を as o. None if the
    string has a kana outside the table."""
    h = _kata2hira(kana)
    syl, i = [], 0
    while i < len(h):
        two = h[i:i + 2]
        if len(two) == 2 and two[1] in "ゃゅょ" and two in HIRAGANA:
            syl.append(two)
            i += 2
        else:
            syl.append(h[i])
            i += 1
    outs = {""}
    pending_tsu = False
    for x in syl:
        if x == "っ":
            pending_tsu = True
            continue
        if x == "ー":
            new = set()
            for o in outs:
                if not o or o[-1] not in _LONG:
                    return None
                for alt in _LONG[o[-1]]:
                    new.add(o[:-1] + alt)
            outs = new
            continue
        if x not in HIRAGANA:
            return None
        alts = list(dict.fromkeys(_ROMAJI_ALT.get(x, []) + [HIRAGANA[x]]))
        new = set()
        for o in outs:
            for a in alts:
                if pending_tsu:
                    for pre in {a[0], "t" if a.startswith("ch") else a[0],
                                "c" if a.startswith("ch") else a[0]}:
                        new.add(o + pre + a)
                else:
                    new.add(o + a)
                # long vowels spelled with a vowel kana (おう, えい, ああ ...)
                if x in "あいうえお" and o and o[-1] in _LONG and (
                        x == "う" and o[-1] in "ou" or x == "い" and o[-1] in "ei"
                        or x == {"a": "あ", "i": "い", "u": "う", "e": "え", "o": "お"}[o[-1]]):
                    for alt in _LONG[o[-1]]:
                        new.add(o[:-1] + alt)
        outs = new
        pending_tsu = False
        if len(outs) > limit:
            outs = set(sorted(outs)[:limit])
    if pending_tsu:
        return None
    return outs


def _hepburn_strict(kana):
    """The game's convention: Hepburn, ー as a macron (shortest-path recomputation)."""
    vs = romaji_variants(kana)
    if vs is None:
        return None
    h = _kata2hira(kana)
    out, tsu, i = "", False, 0
    while i < len(h):
        two = h[i:i + 2]
        x = two if len(two) == 2 and two[1] in "ゃゅょ" and two in HIRAGANA else h[i]
        i += len(x)
        if x == "っ":
            tsu = True
            continue
        if x == "ー":
            out = out[:-1] + {"a": "ā", "i": "ī", "u": "ū", "e": "ē", "o": "ō"}[out[-1]]
            continue
        r = HIRAGANA[x]
        out += (("t" if r.startswith("ch") else r[0]) + r) if tsu else r
        tsu = False
    return out if out in vs else None


def _kana_violations(it):
    """Leaks for a kana item: a distractor that is another valid answer."""
    p, a, d = it["prompt"], it["answer"], it["distractors"]
    sub = it["id"].split(":")[1]
    errs, bad = [], []
    if sub == "k2r":
        vs = romaji_variants(p) or set()
        if a not in vs:
            errs.append("answer is not a romanisation of the prompt")
        bad = [x for x in d if x in vs]
    elif sub == "r2k":
        if p not in (romaji_variants(a) or set()):
            errs.append("answer kana does not romanise to the prompt")
        bad = [x for x in d if p in (romaji_variants(x) or {p})]
    elif sub in ("h2k", "k2h"):
        if _kata2hira(p) != _kata2hira(a) or p == a:
            errs.append("answer is not the prompt in the other script")
        va = romaji_variants(a) or set()
        bad = [x for x in d if _kata2hira(x) == _kata2hira(a)
               or (romaji_variants(x) or va) & va]
    else:
        errs.append(f"unknown kana sub-type {sub}")
    return errs, bad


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

    # ---- okurigana: may this spelling read as the prompt? (recomputed independently) ----
    lone = {}
    for lit in kanji:
        rs = set(kanji[lit]["on"]) | set(kanji[lit]["kun"])
        rs |= {d.split("（")[0] for d in kanji[lit].get("kun_display", ())}
        rs |= readings_by_keb.get(lit, set()) | with_okurigana.get(lit, set())
        lone[lit] = {r for r in rs if r}
    voiced_pair = {}
    for row in ("かが", "きぎ", "くぐ", "けげ", "こご", "さざ", "しじ", "すず", "せぜ", "そぞ",
                "ただ", "ちぢ", "つづ", "てで", "とど", "はばぱ", "ひびぴ", "ふぶぷ", "へべぺ",
                "ほぼぽ"):
        for c in row:
            voiced_pair[c] = set(row)

    def reads_as(chars, part):
        """Can the kanji string `chars` be read `part`? (JMdict reading of the string,
        or a split into lone-kanji readings with rendaku / final っ)."""
        if part in readings_by_keb.get(chars, ()):
            return True
        if not chars:
            return not part
        for r in lone.get(chars[0], ()):
            n = len(r)
            p = part[:n]
            if len(p) != n:
                continue
            if p[0] != r[0] and p[0] not in voiced_pair.get(r[0], ()):
                continue
            if n > 1 and p[-1] != r[-1] and p[-1] != "っ":
                continue
            if p[1:-1] != r[1:-1]:
                continue
            if reads_as(chars[1:], part[n:]):
                return True
        return False

    run_re = re.compile(f"({_HIRA}|[^ぁ-ゖ]+)")

    def spells(text, reading):
        runs = run_re.findall(text)

        def go(i, pos):
            if i == len(runs):
                return pos == len(reading)
            run = runs[i]
            if re.fullmatch(_HIRA, run):
                return reading.startswith(run, pos) and go(i + 1, pos + len(run))
            return any(reads_as(run, reading[pos:end]) and go(i + 1, end)
                       for end in range(pos + 1, len(reading) + 1))

        return go(0, 0)

    small = set("ゃゅょぁぃぅぇぉっゎ")

    def okuri_malformed(x, ans):
        runs = run_re.findall(x)
        if not runs or re.fullmatch(_HIRA, runs[0]) or len(runs) < 2:
            return True
        if "".join(c for c in x if not "ぁ" <= c <= "ゖ") != \
                "".join(c for c in ans if not "ぁ" <= c <= "ゖ"):
            return True  # the kanji must stay the same, in the same order
        for r in runs:
            if not re.fullmatch(_HIRA, r):
                continue
            if r[0] in small or r[0] == "ー":
                return True
            for j, c in enumerate(r):
                if c in "ゃゅょ" and (j == 0 or r[j - 1] not in "きしちにひみりぎじぢびぴ"):
                    return True
        if x[-1] == "っ" or re.search(r"([ぁ-ゖ])\1\1", x):
            return True
        return False

    # ---- okurigana word class / allowed later-start splits / search-only kebs ----
    by_seq = {e["seq"]: e for e in entries}
    verb_kebs = {k for e in entries
                 if any(p.startswith("v") and p != "vs" for p in e.get("pos", ()))
                 for k in e["kebs"]}
    simple = re.compile(f"^([^ぁ-ゖ]+)({_HIRA})$")
    ei_row = set("えけげせぜてでねへべぺめれいきぎしじちぢにひびぴみり")
    i_to_u = dict(zip("いきぎしちにひびみり", "うくぐすつぬふぶむる"))

    def okuri_word(e, keb):
        m = simple.match(keb)
        if not m or e is None:
            return False
        stem, tail = m.groups()
        pos = e.get("pos", set())
        if "exp" in pos or tail[0] in "をは":
            return False
        if any(p.startswith("v") and p != "vs" for p in pos) or "adj-i" in pos:
            return True
        if "adj-na" in pos and tail[-1] in "かた":
            return True
        return bool(pos & {"n", "n-adv", "n-suf"}) and bool(
            {stem + tail + "る", stem + tail[:-1] + i_to_u.get(tail[-1], "?")} & verb_kebs)

    # kanji -> {(kanji reading, first okurigana kana)} of one-kanji + okurigana kebs
    okuri_sib = {}
    for keb, readings in readings_by_keb.items():
        head, tail = keb[:1], keb[1:]
        if not tail or not re.fullmatch(_HIRA, tail) or re.fullmatch(_HIRA, head):
            continue
        for r in readings:
            if r.endswith(tail) and len(r) > len(tail):
                okuri_sib.setdefault(head, set()).add((r[:-len(tail)], tail[0]))

    tails_of = {}
    for keb in all_kebs:
        m = simple.match(keb)
        if m:
            tails_of.setdefault(m.group(1), set()).add(m.group(2))

    def shortened_other_word(ans, x):
        """x = another word's spelling with leading okurigana dropped (鳴す for 鳴らす)."""
        m, ma = simple.match(x), simple.match(ans)
        if not m or not ma:
            return False
        return any(h != ma.group(2) and len(h) > len(m.group(2)) and h.endswith(m.group(2))
                   for h in tails_of.get(m.group(1), ()))

    it_reading = [""]

    def later_start_bad(e, ans, x):
        """x keeps the kanji and its okurigana is a proper suffix of the answer's: only
        the ichidan e/i-row kana before る and the し of 〜しい may be absorbed."""
        m = simple.match(ans)
        if not m or not x.startswith(m.group(1)):
            return False
        stem, tail = m.groups()
        xt = x[len(stem):]
        if not xt or len(xt) >= len(tail) or not tail.endswith(xt):
            return False
        pos = e.get("pos", set()) if e else set()
        if "v1" in pos and len(tail) == 2 and tail[1] == "る" and tail[0] in ei_row:
            ok = xt == "る"
        elif "adj-i" in pos and tail == "しい":
            ok = xt == "い"
        else:
            return True
        if not ok:
            return True
        # another word with the same kanji reading may own the short form (閉まる/閉る)
        kanji_reading = it_reading[0][:len(it_reading[0]) - len(tail)]
        return any(r == kanji_reading and c != tail[0]
                   for r, c in okuri_sib.get(stem[-1], ()))

    def search_only(it):
        if not it["id"].startswith(("w:", "y:", "o:")):
            return False
        _, seq, keb = it["id"].split(":")[:3]
        e = by_seq.get(int(seq))
        return e is not None and bool(set(e.get("ke_inf", {}).get(keb, ()))
                                      & {"sK", "rK", "oK", "iK"})

    kana_romaji = {**HIRAGANA, **KATAKANA}
    out = []
    for z, items in sorted(zones.items()):
        ids = set()
        for it in items:
            where = f"zone {z} {it['id']}"
            d = it["distractors"]
            if search_only(it):
                out.append(f"{where}: search-only / rare kanji form as the word")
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
            elif t == "okurigana":
                ans, reading = it["answer"], it["prompt"]
                if reading not in readings_by_keb.get(ans, ()):
                    out.append(f"{where}: answer is not a valid writing of the prompt")
                if not re.search(_HIRA, ans) or re.match(_HIRA, ans):
                    out.append(f"{where}: answer has no okurigana")
                if not it.get("hint"):
                    out.append(f"{where}: okurigana without hint")
                malformed = [x for x in d if okuri_malformed(x, ans)]
                if malformed:
                    out.append(f"{where}: malformed okurigana distractors {malformed}")
                e = by_seq.get(int(it["id"].split(":")[1]))
                it_reading[0] = reading
                if not okuri_word(e, ans):
                    out.append(f"{where}: not an okurigana word (verb / adjective / "
                               "derived noun, one kanji run + okurigana)")
                bad = [x for x in d if is_real_word(x) or spells(x, reading)
                       or x in KYOYO_FORMS or later_start_bad(e, ans, x)
                       or shortened_other_word(ans, x)]
            elif t == "kana":
                ans = it["answer"]
                if ans in kana_romaji:  # kana answer: no distractor with the same romaji
                    bad = [x for x in d if kana_romaji.get(x) == kana_romaji[ans]]
                else:
                    bad = []
                errs, bad2 = _kana_violations(it)
                out += [f"{where}: {e}" for e in errs]
                bad += [x for x in bad2 if x not in bad]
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
