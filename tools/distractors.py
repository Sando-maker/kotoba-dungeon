"""Wrong-answer (distractor) generation.

Anti-goal #1: never offer a wrong answer that is actually valid. Every function
excludes the answer and everything the caller says is valid, dedupes, caps at
MAX_DISTRACTORS, and returns [] (None for yoji_blank) when fewer than MIN_DISTRACTORS
remain. All output is deterministic for a given random.Random state: candidates are
generated in a stable order (never set iteration order) before shuffling/sampling.
"""

MAX_DISTRACTORS = 8
MIN_DISTRACTORS = 3
# Reading items with a decoy family: up to FIRST_ORDER_DECOY first-order mutations (one
# is the decoy), up to SECOND_ORDER second-order ones and POOL_WITH_DECOY pool words
# (unrelated readings: mutations mostly add voicing/っ/long vowels, so without them a
# plain answer would stand out as the plainest choice). Never more than the cap.
MAX_READING_DISTRACTORS = 10
FIRST_ORDER_DECOY = 5
SECOND_ORDER = 3
POOL_WITH_DECOY = 2

_SMALL_START = set("ゃゅょっぁぃぅぇぉ")
_VOWELS = set("あいうえお")
_I_ROW = set("きしちにひみりぎじぢびぴ")
_O_ROW = set("おこそとのほもよろをごぞどぼぽ")
_E_ROW = set("えけせてねへめれげぜでべぺ")
_TSU_BEFORE = set("かきくけこさしすせそたちつてとぱぴぷぺぽ")

_VOICING_GROUPS = [
    "かが", "きぎ", "くぐ", "けげ", "こご",
    "さざ", "しじ", "すず", "せぜ", "そぞ",
    "ただ", "ちぢ", "つづ", "てで", "とど",
    "はばぱ", "ひびぴ", "ふぶぷ", "へべぺ", "ほぼぽ",
]
_VOICING = {}
for _g in _VOICING_GROUPS:
    for _c in _g:
        _VOICING[_c] = [x for x in _g if x != _c]

# After っ these cannot follow in a (hiragana) word reading: vowels, ん, っ,
# voiced kana (が-ぼ rows) and the h-row. The p-row (いっぱい) is allowed.
_NOT_AFTER_TSU = (set("あいうえおんっ") | set("がぎぐげござじずぜぞだぢづでどばびぶべぼ")
                  | set("はひふへほ"))

_SMALL_LARGE = {"ゃ": "や", "ゅ": "ゆ", "ょ": "よ", "や": "ゃ", "ゆ": "ゅ", "よ": "ょ"}


def is_well_formed_reading(s):
    """Hiragana reading sanity: no bad start/end, no impossible っ / small-ya use."""
    if not s or s[0] in _SMALL_START or s[0] == "ん":
        return False
    if s[-1] == "っ":
        return False
    for i, c in enumerate(s):
        if c == "っ" and s[i + 1] in _NOT_AFTER_TSU:
            return False
        if c == "ん" and s[i + 1:i + 2] == "っ":
            return False
        if c in "ゃゅょ" and (i == 0 or s[i - 1] not in _I_ROW):
            return False
    return True


def _tsu_may_follow(reading, j):
    """May っ be inserted right after reading[j]? Not after ん/っ/ー, nor after a
    non-initial う/い (a long vowel or diphthong tail: こうっこう, せいっかつ)."""
    c = reading[j]
    if c in "んっー":
        return False
    if c in "うい" and j > 0:
        return False
    return True


def reading_mutations(reading):
    """Plausible-looking misreadings, one change each, stable order, deduped.

    Rules: voicing toggles, long-vowel insert/delete (う after o-row/ょ/ゅ,
    い after e-row), っ insert (before k/s/t/p-row; not after ん/っ/ー or a
    non-initial う/い) / delete, small<->large ゃゅょ
    after i-row kana. Only well-formed results are kept; the input is excluded.
    """
    out = []
    n = len(reading)
    for i, c in enumerate(reading):
        for v in _VOICING.get(c, ()):
            out.append(reading[:i] + v + reading[i + 1:])
        if c in _SMALL_LARGE and i > 0 and reading[i - 1] in _I_ROW:
            out.append(reading[:i] + _SMALL_LARGE[c] + reading[i + 1:])
        if c == "っ":
            out.append(reading[:i] + reading[i + 1:])
        nxt = reading[i + 1] if i + 1 < n else ""
        if c in _O_ROW or c in "ょゅ":
            if nxt == "う":
                out.append(reading[:i + 1] + reading[i + 2:])
            else:
                out.append(reading[:i + 1] + "う" + reading[i + 1:])
        if c in _E_ROW:
            if nxt == "い":
                out.append(reading[:i + 1] + reading[i + 2:])
            else:
                out.append(reading[:i + 1] + "い" + reading[i + 1:])
        if i > 0 and c in _TSU_BEFORE and _tsu_may_follow(reading, i - 1):
            out.append(reading[:i] + "っ" + reading[i:])
    seen = set()
    result = []
    for m in out:
        if m != reading and m not in seen and is_well_formed_reading(m):
            seen.add(m)
            result.append(m)
    return result


def _dedupe(items):
    return list(dict.fromkeys(items))


def edit_distance(a, b):
    """Levenshtein distance over code points (same as edit distance in question.js)."""
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def decoy_mutations(answer, decoy, banned):
    """Second-order misreadings: one more mutation of `decoy` (itself a mutation of
    `answer`), kept only if two edits from the answer (a change at another position),
    within one kana of the answer's length, and not in `banned` (the answer's valid
    readings). Well-formed by construction (reading_mutations). Stable order.

    With the decoy B and two of these, a choice set {A, B, B+x, B+y} has B, not the
    answer A, as its edit-distance centroid."""
    return [m for m in reading_mutations(decoy)
            if m != answer and m not in banned
            and abs(len(m) - len(answer)) <= 1 and edit_distance(m, answer) == 2]


def reading_distractors(answer, valid, pool, rng):
    """First-order mutations (shuffled), plus a decoy family when possible, then pool
    fill: same length +-1 and same first kana, then any same length +-1.

    Decoy family: the first mutation B (in shuffled order) with at least two
    decoy_mutations is kept together with up to SECOND_ORDER of them and up to
    FIRST_ORDER_DECOY - 1 other first-order mutations; pool fill then adds
    POOL_WITH_DECOY words (more if that leaves fewer than MAX_DISTRACTORS). Without a
    decoy, up to MAX_DISTRACTORS first-order mutations are kept and pool fill tops up
    to MAX_DISTRACTORS, as before. Never returns answer or anything in `valid`."""
    banned = set(valid) | {answer}
    muts = [m for m in reading_mutations(answer) if m not in banned]
    rng.shuffle(muts)
    out = muts[:MAX_DISTRACTORS]
    target = MAX_DISTRACTORS
    first = set(muts)
    for b in muts:
        second = [m for m in decoy_mutations(answer, b, banned) if m not in first]
        if len(second) >= 2:
            rng.shuffle(second)
            others = [m for m in muts if m != b][:FIRST_ORDER_DECOY - 1]
            out = [b] + others + second[:SECOND_ORDER]
            target = min(MAX_READING_DISTRACTORS,
                         max(MAX_DISTRACTORS, len(out) + POOL_WITH_DECOY))
            break
    if len(out) < target:
        taken = banned | set(out)
        near = [p for p in _dedupe(pool)
                if p not in taken and abs(len(p) - len(answer)) <= 1
                and all("ぁ" <= c <= "ゖ" for c in p)]  # hiragana only
        same_first = [p for p in near if p[:1] == answer[:1]]
        rest = [p for p in near if p[:1] != answer[:1]]
        rng.shuffle(same_first)
        rng.shuffle(rest)
        out += (same_first + rest)[:target - len(out)]
    return out if len(out) >= MIN_DISTRACTORS else []


def _reverse_map(kanji_by_on):
    rev = {}
    for on in sorted(kanji_by_on):
        for k in kanji_by_on[on]:
            if on not in rev.setdefault(k, []):
                rev[k].append(on)
    return rev


def _substitutes(ch, kanji_by_on, on_by_kanji, variants=None):
    """Other kanji sharing any on-reading with ch, sorted (stable). Kanji that are
    variant/old forms of ch in either direction (per `variants`: kanji -> set of
    variant kanji) are never substitutes: 國 for 国 is not a wrong answer."""
    found = set()
    for on in on_by_kanji.get(ch, ()):
        found.update(kanji_by_on.get(on, ()))
    found.discard(ch)
    if variants:
        found -= set(variants.get(ch, ()))
        found = {s for s in found if ch not in variants.get(s, ())}
    return sorted(found)


def writing_distractors(keb, reading, kanji_by_on, all_kebs, rng, on_by_kanji=None,
                        variants=None):
    """Replace one kanji of `keb` with another kanji sharing an on-reading.

    `kanji_by_on` maps on-reading -> [kanji]. `on_by_kanji` (kanji -> [on]) is
    optional; when omitted it is derived by reversing `kanji_by_on`. Results found
    in `all_kebs` (real words, possibly valid homophones) and keb itself are
    excluded, as are variant-form substitutions (see _substitutes). `reading` is
    currently unused.
    """
    if on_by_kanji is None:
        on_by_kanji = _reverse_map(kanji_by_on)
    cands = []
    for i, ch in enumerate(keb):
        for s in _substitutes(ch, kanji_by_on, on_by_kanji, variants):
            w = keb[:i] + s + keb[i + 1:]
            if w != keb and w not in all_kebs:
                cands.append(w)
    cands = _dedupe(cands)
    rng.shuffle(cands)
    cands = cands[:MAX_DISTRACTORS]
    return cands if len(cands) >= MIN_DISTRACTORS else []


def kanji_reading_distractors(k, same_radical, rng, kind):
    """Readings of `kind` ("on"/"kun") taken from same-radical kanji, excluding
    every on AND kun reading of k. [] if fewer than 3 remain."""
    banned = set(k["on"]) | set(k["kun"])
    cands = []
    for other in same_radical:
        if other["literal"] == k["literal"]:
            continue
        cands.extend(r for r in other[kind] if r not in banned)
    cands = _dedupe(cands)
    rng.shuffle(cands)
    cands = cands[:MAX_DISTRACTORS]
    return cands if len(cands) >= MIN_DISTRACTORS else []


def yoji_blank(keb, kanji_by_on, all_yoji, rng, on_by_kanji=None, variants=None):
    """Blank one kanji of a four-character idiom.

    Returns (prompt, answer, distractors) or None. Distractors share an on-reading
    with the answer; any that would form another real idiom in `all_yoji` are
    excluded. Positions with fewer than 3 valid substitutes are not eligible.
    """
    if on_by_kanji is None:
        on_by_kanji = _reverse_map(kanji_by_on)
    options = []
    for i, ch in enumerate(keb):
        subs = [s for s in _substitutes(ch, kanji_by_on, on_by_kanji, variants)
                if keb[:i] + s + keb[i + 1:] not in all_yoji]
        if len(subs) >= MIN_DISTRACTORS:
            options.append((i, subs))
    if not options:
        return None
    i, subs = options[rng.randrange(len(options))]
    subs = list(subs)
    rng.shuffle(subs)
    return keb[:i] + "○" + keb[i + 1:], keb[i], subs[:MAX_DISTRACTORS]


def strip_okurigana(display):
    """'の（む）' -> 'のむ': the form used for every equality/exclusion check."""
    return display.replace("（", "").replace("）", "")


def kanji_display_distractors(cands, banned, rng):
    """Wrong kanji readings from display-form candidates (e.g. 'の（む）').

    `banned` holds stripped forms. A candidate is dropped if its stripped form is
    banned or already taken (dedupe by display AND stripped form; the first
    display form in `cands` order wins). [] if fewer than 3 remain."""
    taken, out = set(banned), []
    for c in cands:
        s = strip_okurigana(c)
        if s in taken or c in out:
            continue
        taken.add(s)
        out.append(c)
    rng.shuffle(out)
    out = out[:MAX_DISTRACTORS]
    return out if len(out) >= MIN_DISTRACTORS else []
