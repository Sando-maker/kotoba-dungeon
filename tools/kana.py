"""Zone 0: kana tables and kana quiz items (type "kana").

Item kinds: kana -> romaji, romaji -> kana, hiragana -> katakana, katakana -> hiragana.
Distractors: lookalikes first, then same-table kana of the same length (preferring
the same final kana for yoon). A kana with the same romaji as the answer (じ/ぢ,
ず/づ) is always treated as valid and never offered as a wrong answer.
"""

_BASIC = [
    ("あ", "a"), ("い", "i"), ("う", "u"), ("え", "e"), ("お", "o"),
    ("か", "ka"), ("き", "ki"), ("く", "ku"), ("け", "ke"), ("こ", "ko"),
    ("さ", "sa"), ("し", "shi"), ("す", "su"), ("せ", "se"), ("そ", "so"),
    ("た", "ta"), ("ち", "chi"), ("つ", "tsu"), ("て", "te"), ("と", "to"),
    ("な", "na"), ("に", "ni"), ("ぬ", "nu"), ("ね", "ne"), ("の", "no"),
    ("は", "ha"), ("ひ", "hi"), ("ふ", "fu"), ("へ", "he"), ("ほ", "ho"),
    ("ま", "ma"), ("み", "mi"), ("む", "mu"), ("め", "me"), ("も", "mo"),
    ("や", "ya"), ("ゆ", "yu"), ("よ", "yo"),
    ("ら", "ra"), ("り", "ri"), ("る", "ru"), ("れ", "re"), ("ろ", "ro"),
    ("わ", "wa"), ("を", "wo"), ("ん", "n"),
]
_VOICED = [
    ("が", "ga"), ("ぎ", "gi"), ("ぐ", "gu"), ("げ", "ge"), ("ご", "go"),
    ("ざ", "za"), ("じ", "ji"), ("ず", "zu"), ("ぜ", "ze"), ("ぞ", "zo"),
    ("だ", "da"), ("ぢ", "ji"), ("づ", "zu"), ("で", "de"), ("ど", "do"),
    ("ば", "ba"), ("び", "bi"), ("ぶ", "bu"), ("べ", "be"), ("ぼ", "bo"),
    ("ぱ", "pa"), ("ぴ", "pi"), ("ぷ", "pu"), ("ぺ", "pe"), ("ぽ", "po"),
]
_YOON_BASES = [
    ("き", "ky"), ("し", "sh"), ("ち", "ch"), ("に", "ny"), ("ひ", "hy"),
    ("み", "my"), ("り", "ry"), ("ぎ", "gy"), ("じ", "j"), ("び", "by"), ("ぴ", "py"),
]


def _build_hiragana():
    table = dict(_BASIC + _VOICED)
    for base, cons in _YOON_BASES:
        for small, vowel in (("ゃ", "a"), ("ゅ", "u"), ("ょ", "o")):
            table[base + small] = cons + vowel
    return table


def _to_kata(s):
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in s)


HIRAGANA = _build_hiragana()
KATAKANA = {_to_kata(k): v for k, v in HIRAGANA.items()}

LOOKALIKES = [
    {"さ", "ち"}, {"さ", "き"}, {"ぬ", "め"}, {"は", "ほ"}, {"は", "け"},
    {"あ", "お"}, {"い", "り"}, {"る", "ろ"}, {"わ", "れ", "ね"}, {"こ", "に"},
    {"ま", "も"}, {"う", "ら"}, {"す", "む"}, {"く", "へ"}, {"の", "め"},
    {"ね", "れ"}, {"し", "つ"}, {"た", "な"}, {"ぬ", "ね"}, {"ゆ", "よ"},
    {"シ", "ツ"}, {"ソ", "ン"}, {"シ", "ン"}, {"ソ", "リ"}, {"ク", "ケ", "タ"},
    {"ウ", "ワ", "フ"}, {"ア", "マ"}, {"コ", "ユ"}, {"チ", "テ"}, {"ノ", "メ"},
    {"ヌ", "ス"}, {"ハ", "ル"}, {"ロ", "コ"}, {"ナ", "メ"}, {"エ", "ユ"},
    {"セ", "ヤ"}, {"ラ", "ヲ"}, {"ヨ", "ユ"},
]

_MAX = 5


def _lookalikes(kana):
    """Lookalikes of a single kana (stable order), or of the base of a yoon."""
    head, tail = kana[0], kana[1:]
    found = []
    for group in LOOKALIKES:
        if head in group:
            for other in sorted(group):
                if other != head and other + tail not in found:
                    found.append(other + tail)
    return found


def _kana_choices(answer, table, rng):
    """Wrong kana for `answer` from `table` (same script)."""
    romaji = table[answer]
    banned = {k for k, r in table.items() if r == romaji}
    out = [k for k in _lookalikes(answer) if k in table and k not in banned]
    rest = [k for k in table if k not in banned and k not in out and len(k) == len(answer)]
    same_tail = [k for k in rest if k[1:] == answer[1:]]
    other = [k for k in rest if k[1:] != answer[1:]]
    rng.shuffle(same_tail)
    rng.shuffle(other)
    if len(answer) > 1:
        rest = same_tail + other
    else:
        rest = rest[:]
        rng.shuffle(rest)
    out += rest
    return out[:_MAX]


def _romaji_choices(answer_kana, table, rng):
    romaji = table[answer_kana]
    out = []
    for k in _kana_choices(answer_kana, table, rng):
        r = table[k]
        if r != romaji and r not in out:
            out.append(r)
    return out[:_MAX]


def zone0_items(rng):
    items = []
    for script, table in (("h", HIRAGANA), ("k", KATAKANA)):
        for kana, romaji in table.items():
            items.append({"id": f"kana:k2r:{kana}", "type": "kana", "prompt": kana,
                          "answer": romaji, "distractors": _romaji_choices(kana, table, rng),
                          "gloss": romaji})
        seen = set()
        for kana, romaji in table.items():
            if romaji in seen:  # じ/ぢ: ask once, answer is the common one
                continue
            seen.add(romaji)
            items.append({"id": f"kana:r2k:{script}:{romaji}", "type": "kana",
                          "prompt": romaji, "answer": kana,
                          "distractors": _kana_choices(kana, table, rng), "gloss": romaji})
    for hira, romaji in HIRAGANA.items():
        kata = _to_kata(hira)
        items.append({"id": f"kana:h2k:{hira}", "type": "kana", "prompt": hira,
                      "answer": kata, "distractors": _kana_choices(kata, KATAKANA, rng),
                      "gloss": romaji})
        items.append({"id": f"kana:k2h:{kata}", "type": "kana", "prompt": kata,
                      "answer": hira, "distractors": _kana_choices(hira, HIRAGANA, rng),
                      "gloss": romaji})
    # お/を (オ/ヲ; romaji o/wo) sound the same: never a wrong answer for each other. Filtered
    # after generation so the rng stream (and every later item) is unchanged.
    for it in items:
        it["distractors"] = [x for x in it["distractors"]
                             if {x, it["answer"]} not in _HOMOPHONE_KANA]
    return [it for it in items if len(it["distractors"]) >= 3]


_HOMOPHONE_KANA = [{"お", "を"}, {"オ", "ヲ"}, {"o", "wo"}]


# ---------------------------------------------------------------------------
# Multi-kana strings (zone 0 x3): 2-3 syllables with dakuten/handakuten, yoon, sokuon
# and (katakana only) the long-vowel mark ー, rule-generated so every answer is certain.
#
# Romanisation convention: Hepburn with macrons, used ONLY for ー (カー -> kā). Strings
# never contain anything whose romanisation is ambiguous between conventions:
# - no vowel kana after the first syllable (no おう/えい/いい: ō/ou/oo, ei/ē);
# - no ぢ/づ/を (ji/zu/o clash with じ/ず/お), no っ before ち (tch/cch);
# - ん never before a vowel, a y-kana or a b/m/p kana (n'/m variants);
# - ー never toggled by a mutation (kohī vs kōhī: macron-less spellings are a
#   convention of their own).
# Distractors change ONE syllable (lookalike head kana, voicing toggle, yoon <-> plain
# i-row kana, adding/removing っ before it) and are kept only if the result follows
# the same rules and sounds different (its Hepburn differs from the answer's).
# ---------------------------------------------------------------------------

_STR_EXCLUDE = set("ぢづを")
_VOWEL_KANA = set("あいうえお")
_MACRON = {"a": "ā", "i": "ī", "u": "ū", "e": "ē", "o": "ō"}
_STR_SYLLABLES = [k for k in HIRAGANA if not (set(k) & _STR_EXCLUDE)]


def to_hira(s):
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def syllables(s):
    """Split a kana string into syllables (yoon kept together; っ, ー separate)."""
    h = to_hira(s)
    out, i = [], 0
    while i < len(h):
        if h[i:i + 2] in HIRAGANA and len(h[i:i + 2]) == 2:
            out.append(s[i:i + 2])
            i += 2
        else:
            out.append(s[i])
            i += 1
    return out


def hepburn(s):
    """Hepburn romaji of a kana string (hiragana or katakana); ー -> macron. None for
    anything outside the table."""
    out, double = "", False
    for syl in syllables(s):
        h = to_hira(syl)
        if h == "っ":
            if double:
                return None
            double = True
            continue
        if h == "ー":
            if not out or out[-1] not in _MACRON:
                return None
            out = out[:-1] + _MACRON[out[-1]]
            continue
        r = HIRAGANA.get(h)
        if r is None:
            return None
        if double:
            r = ("t" + r) if r.startswith("ch") else (r[0] + r)
            double = False
        out += r
    return None if double else out


def string_ok(s, katakana=False, allow_long=False):
    """Does a kana string follow the generation rules above?"""
    syl = syllables(s)
    hs = [to_hira(x) for x in syl]
    real = [x for x in hs if x not in ("っ", "ー")]
    if len(real) < 2 or hepburn(s) is None:
        return False
    if any(c in _STR_EXCLUDE for c in "".join(hs)):
        return False
    if any(("ァ" <= c <= "ヶ") != katakana for c in s if c != "ー"):
        return False
    for i, x in enumerate(hs):
        nxt = hs[i + 1] if i + 1 < len(hs) else None
        if x in _VOWEL_KANA and i > 0:
            return False
        if x == "ー":
            if not (katakana and allow_long) or i == 0 or hs[i - 1] in ("っ", "ー", "ん"):
                return False
        if x == "っ":
            if i == 0 or nxt is None or hs[i - 1] in ("っ", "ん", "ー"):
                return False
            r = HIRAGANA.get(nxt, "")
            if not r or r[0] not in "kstp" or r.startswith("ch"):
                return False
        if x == "ん":
            if i == 0:
                return False
            if nxt is not None:
                r = HIRAGANA.get(nxt, "")
                if not r or r[0] in "aiueoymbp":
                    return False
    return True


_ROWS = ["かきくけこ", "がぎぐげご", "さしすせそ", "ざじずぜぞ", "たちつてと", "だでど",
         "なにぬねの", "はひふへほ", "ばびぶべぼ", "ぱぴぷぺぽ", "まみむめも", "やゆよ",
         "らりるれろ"]
_ROW_OF = {c: row for row in _ROWS for c in row}


def _syl_subs(syl):
    """Single-syllable replacements (hiragana, stable order): lookalikes of the head,
    voicing toggles, other vowels of the same consonant row, other small ゃゅょ of a
    yoon, and the yoon of a plain i-row kana."""
    from tools.distractors import _VOICING  # local import: kana.py stays standalone
    head, tail = syl[0], syl[1:]
    out = []
    for group in LOOKALIKES:
        if head in group:
            out += [o + tail for o in sorted(group) if o != head]
    out += [v + tail for v in _VOICING.get(head, ())]
    if not tail:  # same consonant, other vowel (か -> き/く/け/こ)
        row = _ROW_OF.get(head, "")
        out += [c for c in row if c != head]
    if tail:  # yoon: other small ya/yu/yo
        out += [head + t for t in "ゃゅょ" if t != tail]
    else:  # plain i-row kana -> its yoon
        if head + "ゃ" in HIRAGANA:
            out += [head + "ょ"]
    return [x for x in dict.fromkeys(out) if x in HIRAGANA and x != syl]


def string_mutations(s, katakana=False, allow_long=False):
    """One-syllable changes of s (same script), well-formed and differently sounding,
    grouped by position: [(pos, [mutant, ...])] in position order."""
    syl = syllables(s)
    base = hepburn(s)
    groups = []
    for i, x in enumerate(syl):
        h = to_hira(x)
        if h in ("っ", "ー"):
            continue
        cands = []
        for sub in _syl_subs(h):
            new = sub if not katakana else "".join(_to_kata(c) for c in sub)
            cands.append(syl[:i] + [new] + syl[i + 1:])
        # sokuon toggle in front of this syllable
        tsu = "ッ" if katakana else "っ"
        if i > 0 and to_hira(syl[i - 1]) == "っ":
            cands.append(syl[:i - 1] + syl[i:])
        elif i > 0:
            cands.append(syl[:i] + [tsu] + syl[i:])
        out = []
        for c in cands:
            m = "".join(c)
            if m != s and m not in out and string_ok(m, katakana, allow_long) \
                    and hepburn(m) != base:
                out.append(m)
        if out:
            groups.append((i, out))
    return groups


def _subst_index(a, b):
    """Index of the single differing character if a and b differ by exactly one
    substitution, else None."""
    if len(a) != len(b):
        return None
    diff = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
    return diff[0] if len(diff) == 1 else None


def string_distractors(s, rng, katakana=False, allow_long=False, show=None):
    """Up to _STR_MAX wrong strings (mutations of s), as displayed by `show` (identity,
    or hepburn for romaji choices). The core is >= 3 mutations whose DISPLAYED form
    changes the same single character of the displayed answer: all pairwise one edit
    apart, so the answer is not the edit-distance centroid. Other mutations top up."""
    show = show or (lambda x: x)
    ans = show(s)
    shown = []
    for _, ms in string_mutations(s, katakana, allow_long):
        for m in ms:
            d = show(m)
            if d and d != ans and d not in shown:
                shown.append(d)
    by_idx = {}
    for d in shown:
        i = _subst_index(ans, d)
        if i is not None:
            by_idx.setdefault(i, []).append(d)
    rich = [by_idx[i] for i in sorted(by_idx) if len(by_idx[i]) >= 3]
    if not rich:
        return []
    core = list(rich[rng.randrange(len(rich))])
    rng.shuffle(core)
    others = [d for d in shown if d not in core]
    rng.shuffle(others)
    return (core[:5] + others)[:_STR_MAX]


_STR_MAX = 8


def _random_string(rng, katakana, allow_long):
    n = rng.choice((2, 2, 3))
    syl = []
    for i in range(n):
        if i > 0 and rng.random() < 0.18:
            syl.append("っ")
        syl.append(rng.choice(_STR_SYLLABLES))
        if katakana and allow_long and rng.random() < 0.3:
            syl.append("ー")
    s = "".join(syl)
    return "".join(_to_kata(c) for c in s) if katakana else s


# (sub id, script, how many)
STRING_PLAN = [("k2r", "h", 220), ("k2r", "k", 220), ("r2k", "h", 220), ("r2k", "k", 220),
               ("h2k", "h", 180), ("k2h", "k", 180)]


def zone0_string_items(rng):
    """Multi-kana items (type "kana", ids kana:<sub>:...; never clash with the
    single-kana ids, which are one syllable). Strings are drawn until each sub-plan
    has its count of items with >= 3 distractors (bounded tries)."""
    items = []
    used = set()
    for sub, script, n in STRING_PLAN:
        kata = script == "k"
        long_ok = sub in ("k2r", "r2k")  # ー only where the romaji pins it down
        made = tries = 0
        while made < n and tries < n * 500:
            tries += 1
            s = _random_string(rng, kata, long_ok)
            if s in used or not string_ok(s, kata, long_ok):
                continue
            used.add(s)
            r = hepburn(s)
            if sub == "k2r":
                d = string_distractors(s, rng, kata, long_ok, hepburn)
                it = {"id": f"kana:k2r:{s}", "prompt": s, "answer": r}
            elif sub == "r2k":
                d = string_distractors(s, rng, kata, long_ok)
                it = {"id": f"kana:r2k:{script}:{r}", "prompt": r, "answer": s}
            else:
                other = "".join(_to_kata(c) for c in s) if sub == "h2k" else to_hira(s)
                d = string_distractors(other, rng, sub == "h2k", False)
                it = {"id": f"kana:{sub}:{s}", "prompt": s, "answer": other}
            if len(d) < 3:
                continue
            items.append({"id": it["id"], "type": "kana", "prompt": it["prompt"],
                          "answer": it["answer"], "distractors": d, "gloss": r})
            made += 1
    return items
