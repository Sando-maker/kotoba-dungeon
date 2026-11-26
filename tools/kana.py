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
    return [it for it in items if len(it["distractors"]) >= 3]
