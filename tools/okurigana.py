"""Okurigana items: prompt = kana reading, answer = the keb (kanji + okurigana),
distractors = the same kanji with the okurigana split or ending wrong.

Anti-goal #1: a distractor is never a real spelling. Every candidate is rejected if
it is a JMdict keb of ANY entry (after folding variant/alternate kanji: the caller
passes a `_KebSet`), if it could spell the prompt reading with each kanji run read
by a reading that kanji is known to take (could_spell: KANJIDIC on/kun/kun stems,
JMdict lone-kanji and okurigana-keb readings, rendaku/sokuon allowed), or if it is
malformed (empty okurigana, okurigana starting with a small kana / ー, small ゃゅょ
not after an i-row kana, a final っ, っ before a vowel/ん/voiced kana, a kana three
times in a row).

Shapes (all keep the kanji and their order):
- boundary shifts: okurigana starts 1-2 kana later (食べる -> 食る) or earlier, taking
  the end of the kanji's reading (美しい -> 美くしい, 少ない -> 少くない); a run never
  becomes empty, so a whole okurigana run is never dropped (受け付け -> 受付け is a
  real, allowed form and must never be offered as wrong);
- voicing toggles of an okurigana kana (食べる -> 食へる);
- the final kana swapped for a plain kana with the same vowel (食べる -> 食べく),
  〜い -> 〜しい (古い -> 古しい);
- the final kana dropped (美しい -> 美し) or doubled (食べる -> 食べるる).
Second-order shapes (one more change of a first-order one, two edits from the answer)
form a decoy family like reading_distractors, so the answer is not always the
edit-distance centroid.
"""
import re

from tools.distractors import (
    MAX_DISTRACTORS, MIN_DISTRACTORS, _VOICING, edit_distance,
)

MAX_OKURI_DISTRACTORS = 10
FIRST_ORDER = 5
SECOND_ORDER = 3

_KANJI_CH = "[㐀-䶿一-鿿豈-﫿々\U00020000-\U0002fa1f]"
_RUN_RE = re.compile(f"({_KANJI_CH}+|[ぁ-ゖ]+)")
_OKURI_KEB_RE = re.compile(f"^(?:{_KANJI_CH}+[ぁ-ゖ]+)+(?:{_KANJI_CH}+)?$")
_SMALL = set("ゃゅょぁぃぅぇぉっゎ")
_I_ROW = set("きしちにひみりぎじぢびぴ")
_NOT_AFTER_TSU = (set("あいうえおんっ") | set("がぎぐげござじずぜぞだぢづでどばびぶべぼ")
                  | set("はひふへほ"))


def is_okurigana_keb(keb):
    """Kanji first, then alternating kanji / hiragana runs, at least one hiragana run."""
    return bool(_OKURI_KEB_RE.match(keb))


def split_runs(keb):
    """'申し込む' -> ['申', 'し', '込', 'む'] (kanji and hiragana runs alternate)."""
    return _RUN_RE.findall(keb)


def align(keb, reading):
    """Readings of each kanji run, as [(kind, text, reading)] with kind 'K'/'H' (H runs
    carry their own text as reading). None unless the alignment is unique and every
    kanji run reads at least one kana."""
    runs = split_runs(keb)
    if not runs or "".join(runs) != keb or "ぁ" <= runs[0][0] <= "ゖ":
        return None
    sols = []

    def rec(i, pos, acc):
        if len(sols) > 1:
            return
        if i == len(runs):
            if pos == len(reading):
                sols.append(list(acc))
            return
        run = runs[i]
        if "ぁ" <= run[0] <= "ゖ":
            if reading.startswith(run, pos):
                acc.append(("H", run, run))
                rec(i + 1, pos + len(run), acc)
                acc.pop()
            return
        for end in range(pos + 1, len(reading) + 1):
            acc.append(("K", run, reading[pos:end]))
            rec(i + 1, end, acc)
            acc.pop()

    rec(0, 0, [])
    return sols[0] if len(sols) == 1 else None


def text_of(segs):
    return "".join(t for _, t, _ in segs)


def okurigana_well_formed(segs, answer_segs=None):
    """Kana-run sanity for a candidate (see module doc). `answer_segs` lets a run start
    with ん only where the answer's run does too."""
    if not segs or segs[0][0] != "K":
        return False
    for i, (kind, t, r) in enumerate(segs):
        if kind == "K":
            if not r:
                return False
            continue
        if not t or not all("ぁ" <= c <= "ゖ" for c in t):
            return False
        if t[0] in _SMALL or t[0] == "ー":
            return False
        if t[0] == "ん" and not (answer_segs and answer_segs[i][1][:1] == "ん"):
            return False
        for j, c in enumerate(t):
            if c in "ゃゅょ" and (j == 0 or t[j - 1] not in _I_ROW):
                return False
            if c == "っ":
                if j + 1 >= len(t):
                    if i == len(segs) - 1:
                        return False
                elif t[j + 1] in _NOT_AFTER_TSU:
                    return False
        if t[-1] == "っ" and i == len(segs) - 1:
            return False
    # no kana repeated three times in a row (食べるるる)
    s = text_of(segs)
    return not re.search(r"([ぁ-ゖ])\1\1", s)


# Plain kana by vowel, for the final-kana swap (食べる -> 食べく, 古い -> 古ひ). Same vowel,
# other consonant: the same consonant would give real inflected forms (食べろ, 起こせ),
# and き/し after an 〜い adjective stem are its classical forms (古き, 古し).
_COLUMNS = ["あかさたなはまやらわ", "いきしちにひみり", "うくすつぬふむゆる", "えけせてねへめれ",
            "おこそとのほもよろ"]
_COLUMN_OF = {c: col for col in _COLUMNS for c in col}


def _mutations(segs):
    """First-order changes of a segment list (stable order)."""
    out = []
    last = len(segs) - 1
    for i, (kind, t, r) in enumerate(segs):
        if kind != "H" or i == 0 or segs[i - 1][0] != "K":
            continue
        _, kt, kr = segs[i - 1]
        # okurigana starts later (the kanji absorbs the first n kana): final run only;
        # dropping kana inside a compound (取り扱う -> 取扱う) is often an allowed form
        if i == last:
            for n in (1, 2):
                if len(t) > n:
                    out.append(segs[:i - 1] + [("K", kt, kr + t[:n]), ("H", t[n:], t[n:])])
        # okurigana starts earlier: it takes the last n kana of the kanji's reading
        for n in (1, 2):
            if len(kr) > n:
                nt = kr[-n:] + t
                out.append(segs[:i - 1] + [("K", kt, kr[:-n]), ("H", nt, nt)] + segs[i + 1:])
        # voicing toggles inside the okurigana
        for j, c in enumerate(t):
            for v in _VOICING.get(c, ()):
                nt = t[:j] + v + t[j + 1:]
                out.append(segs[:i] + [("H", nt, nt)] + segs[i + 1:])
        if i == last:
            # final kana -> another plain kana with the same vowel (食べる -> 食べく)
            for v in _COLUMN_OF.get(t[-1], ""):
                if v != t[-1] and not (t[-1] == "い" and v in "きし"):
                    nt = t[:-1] + v
                    out.append(segs[:i] + [("H", nt, nt)])
            # 〜い -> 〜しい (古い -> 古しい)
            if t.endswith("い") and not t.endswith("しい"):
                nt = t[:-1] + "しい"
                out.append(segs[:i] + [("H", nt, nt)])
            # final kana dropped (美しい -> 美し): the only shorter shape left when the
            # kanji cannot absorb kana (美い is a sound-alike, often a real form)
            if len(t) >= 2:
                out.append(segs[:i] + [("H", t[:-1], t[:-1])])
            # doubled final kana (食べる -> 食べるる)
            if t[-1] not in _SMALL and t[-1] != "ん":
                nt = t + t[-1]
                out.append(segs[:i] + [("H", nt, nt)])
    return out


def okurigana_candidates(segs):
    """(first_order, second_order_by_first) candidate texts, well-formed only."""
    answer = text_of(segs)
    first, seen = [], {answer}
    firsts = []
    for m in _mutations(segs):
        t = text_of(m)
        if t not in seen and okurigana_well_formed(m, segs):
            seen.add(t)
            first.append(t)
            firsts.append(m)
    second = {}
    for m, t in zip(firsts, first):
        out = []
        for m2 in _mutations(m):
            t2 = text_of(m2)
            if (t2 != answer and t2 not in out and edit_distance(t2, answer) == 2
                    and abs(len(t2) - len(answer)) <= 2 and okurigana_well_formed(m2, segs)):
                out.append(t2)
        second[t] = out
    return first, second


def kanji_readings(kanji, readings_by_keb, okuri_index=None):
    """kanji -> every reading it may take alone: KANJIDIC on, kun, kun stems (あき of
    あき（らか）), JMdict readings of the lone kanji as a keb and (okuri_index) of its
    kanji+okurigana kebs and their stems."""
    out = {}
    for lit, k in kanji.items():
        rs = set(k["on"]) | set(k["kun"])
        rs |= {d.split("（")[0] for d in k.get("kun_display", ())}
        rs |= set(readings_by_keb.get(lit, ()))
        if okuri_index:
            rs |= okuri_index.get(lit, set())
        out[lit] = {r for r in rs if r}
    return out


_DAKU = {}
for _row in ("かが", "きぎ", "くぐ", "けげ", "こご", "さざ", "しじ", "すず", "せぜ", "そぞ",
             "ただ", "ちぢ", "つづ", "てで", "とど", "はばぱ", "ひびぴ", "ふぶぷ", "へべぺ", "ほぼぽ"):
    for _c in _row:
        _DAKU[_c] = _row


def _run_reads(run, portion, known, readings_by_keb):
    """Can the kanji run `run` be read `portion`? Its JMdict readings as a keb, or a
    split into per-kanji known readings, each allowing rendaku on its first kana and
    a final っ (sokuon) — generous on purpose: more readings = fewer distractors."""
    if portion in readings_by_keb.get(run, ()):
        return True

    def rec(i, pos):
        if i == len(run):
            return pos == len(portion)
        for r in known.get(run[i], ()):
            for end in range(pos + 1, len(portion) + 1):
                p = portion[pos:end]
                if len(p) != len(r):
                    continue
                ok = all(a == b for a, b in zip(p[1:-1], r[1:-1])) if len(r) > 2 else True
                if not ok:
                    continue
                if p[0] != r[0] and p[0] not in _DAKU.get(r[0], ""):
                    continue
                if len(r) > 1 and p[-1] != r[-1] and p[-1] != "っ":
                    continue
                if rec(i + 1, end):
                    return True
        return False

    return rec(0, 0)


def could_spell(text, reading, known, readings_by_keb):
    """Could `text` (kanji runs + hiragana runs) be a spelling of `reading`, with every
    kanji run read by a reading it is known to take? True = treat as valid."""
    runs = split_runs(text)
    if "".join(runs) != text or not runs:
        return True  # unexpected shape: be safe

    def rec(i, pos):
        if i == len(runs):
            return pos == len(reading)
        run = runs[i]
        if "ぁ" <= run[0] <= "ゖ":
            return reading.startswith(run, pos) and rec(i + 1, pos + len(run))
        for end in range(pos + 1, len(reading) + 1):
            if _run_reads(run, reading[pos:end], known, readings_by_keb) and rec(i + 1, end):
                return True
        return False

    return rec(0, 0)


def sounds_like(text, reading):
    """Does `text` still match the reading if each kanji run may read anything (one kana
    or more)? True for boundary shifts (美くしい ~ うつくしい), False when a kana changed
    (美じい). Mirrors soundsLike() in web/js/question.js."""
    runs = split_runs(text)
    pat = "".join(re.escape(r) if "ぁ" <= r[0] <= "ゖ" else ".+" for r in runs)
    return bool(re.fullmatch(pat, reading))


def okurigana_distractors(keb, reading, real_words, known, readings_by_keb, rng):
    """Distractors for an okurigana item, or [] (fewer than MIN_DISTRACTORS, no unique
    alignment, or no wrong split that still sounds like the reading: an item whose
    wrong answers all change the sound only tests kana, not okurigana).
    `real_words` supports `in` (every JMdict keb, variant-folded); `known` is
    kanji_readings(...). A candidate that could_spell the reading is never used.
    Sound-alike first-order candidates (boundary shifts) are always kept."""
    segs = align(keb, reading)
    if segs is None:
        return []

    def ok(t):
        return (t != keb and t not in real_words
                and not could_spell(t, reading, known, readings_by_keb))

    first, second = okurigana_candidates(segs)
    first = [t for t in first if ok(t)]
    rng.shuffle(first)
    alike = [t for t in first if sounds_like(t, reading)]
    if not alike:
        return []
    m = marks(keb)
    # Pool for question.js, which always shows a sound-alike (shape penalty) and mixes
    # triples so the centroid / plainest guesses hit ~1 in 4. That needs, besides the
    # sound-alike decoy B, B's own family (B is then the centroid) with a member as
    # plain as the answer, and other wrong answers no less plain than the answer.
    out = []
    for b in alike:
        fam = [t for t in second.get(b, ()) if ok(t) and t not in first]
        if len(fam) >= 2:
            rng.shuffle(fam)
            fam.sort(key=lambda t: marks(t) > m)  # stable: plain members first
            out = [b] + fam[:SECOND_ORDER]
            break
    rest = [t for t in alike + first if t not in out]
    rest.sort(key=lambda t: (t not in alike, marks(t) > m))  # stable within groups
    out += rest
    out = list(dict.fromkeys(out))[:MAX_OKURI_DISTRACTORS]
    return out if len(out) >= MIN_DISTRACTORS else []


_VOICED = set("がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ")


def marks(s):
    """question.js `marks`: characters + dakuten/handakuten."""
    return len(s) + sum(c in _VOICED for c in s)
