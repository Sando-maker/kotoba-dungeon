"""Zone assignment: 0 kana, 1-5 JLPT N5..N1, 6 Kanji Kentei pre-1 (approx), 7 Kanji Kentei 1 (approx)."""
import re

JOUYOU_GRADES = {1, 2, 3, 4, 5, 6, 8}

_KANJI_RE = re.compile("[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U0002fa1f]")


def kanji_zone(k):
    """Zone of a single kanji: jouyou -> None (belongs to JLPT zones),
    JIS X 0208 row 16-47 (level 1) -> 6, 48-84 (level 2) -> 7, else None."""
    if k["grade"] in JOUYOU_GRADES:
        return None
    row = k["jis_row"]
    if row is None:
        return None
    if 16 <= row <= 47:
        return 6
    if 48 <= row <= 84:
        return 7
    return None


def word_zone(entry, keb, jlpt, kanji):
    """Zone for one written form of a JMdict entry, or None if it is not quizzed.

    JLPT list wins (N5 -> 1 ... N1 -> 5). Otherwise the highest kanji_zone among
    its kanji; a word of only jouyou kanji is zone 6 if tagged yoji, else None.
    A kanji missing from KANJIDIC2, or non-jouyou without a JIS row, makes the
    word untestable (None).
    """
    level = jlpt.get(entry["seq"])
    if level is not None:
        return 6 - level
    zones = []
    for ch in _KANJI_RE.findall(keb):
        info = kanji.get(ch)
        if info is None:
            return None
        if info["grade"] in JOUYOU_GRADES:
            continue
        z = kanji_zone(info)
        if z is None:
            return None
        zones.append(z)
    if zones:
        return max(zones)
    return 6 if "yoji" in entry["misc"] else None
