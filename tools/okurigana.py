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
- boundary shifts: okurigana starts one kana later only for an ichidan 〜Xる / 〜しい
  adjective ending (食べる -> 食る, 正しい -> 正い; later_start_ok), or 1-2 earlier, taking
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


_EI_ROW = set("えけげせぜてでねへべぺめれいきぎしじちぢにひびぴみり")


def later_start_ok(cls, run):
    """May the kanji absorb the first okurigana kana (the okurigana start one kana later)?
    Only where that kana is the 通則1 inflectional ending with no 許容 spelling: the e/i-row
    kana of an ichidan verb's 〜Xる (食べる -> 食る, wrong) and the し of an 〜しい adjective
    (正しい -> 正い, wrong). Elsewhere a later start is often an officially allowed (許容)
    spelling (起る, 終る, 恐しい, 動す, 始り) and must never be offered as wrong."""
    if cls == "v1":
        return len(run) == 2 and run[1] == "る" and run[0] in _EI_ROW
    if cls == "shii":
        return run == "しい"
    return False


def _mutations(segs, cls=None):
    """First-order changes of a segment list (stable order). `cls`: okurigana_class of
    the answer (enables the one allowed later-start shift, see later_start_ok)."""
    out = []
    last = len(segs) - 1
    for i, (kind, t, r) in enumerate(segs):
        if kind != "H" or i == 0 or segs[i - 1][0] != "K":
            continue
        _, kt, kr = segs[i - 1]
        # okurigana starts one kana later (the kanji absorbs it): see later_start_ok
        if i == last and later_start_ok(cls, t):
            out.append(segs[:i - 1] + [("K", kt, kr + t[:1]), ("H", t[1:], t[1:])])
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


def okurigana_candidates(segs, cls=None):
    """(first_order, second_order_by_first) candidate texts, well-formed only."""
    answer = text_of(segs)
    first, seen = [], {answer}
    firsts = []
    for m in _mutations(segs, cls):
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


# Officially allowed (許容) spellings from 送り仮名の付け方 (通則1/2/4/6 examples): never
# a wrong answer, even when JMdict happened not to list one. Checked again in the audit.
KYOYO_FORMS = {
    # 通則1 許容
    "表わす", "著わす", "現われる", "行なう", "断わる", "賜わる",
    # 通則2 許容
    "浮ぶ", "生れる", "押える", "捕える", "晴やか", "積る", "聞える", "当る", "終る", "変る",
    # 通則4 許容 (nouns)
    "曇", "届", "願", "晴", "当り", "代り", "向い", "狩", "答", "問", "祭", "群", "憩",
    # 通則6 許容 (compounds)
    "書抜く", "申込む", "打ち合せる", "打合せる", "向い合せる", "聞苦しい", "待遠しい",
    "田植", "封切", "落書", "雨上り", "日当り", "夜明し", "入江", "飛火", "合せ鏡",
    "預り金", "抜駆け", "暮し向き", "売上げ", "売上", "取扱い", "取扱", "乗換え", "乗換",
    "引換え", "引換", "申込み", "申込", "移り変り", "有難み", "待遠しさ", "立ち居振舞い",
    "立居振舞い", "立居振舞", "呼出し電話", "呼出電話",
}


def okurigana_tails(kebs):
    """kanji run -> {okurigana} over JMdict kebs of one kanji run + hiragana (鳴: らす, く,
    る ...). A wrong answer equal to such a word with leading okurigana dropped (鳴す for
    鳴らす, 疑しい for 疑わしい, 刺る for 刺さる) is that word's allowed (許容) short spelling."""
    out = {}
    for k in kebs:
        m = re.match(f"^({_KANJI_CH}+)([ぁ-ゖ]+)$", k)
        if m:
            out.setdefault(m.group(1), set()).add(m.group(2))
    return out


def okurigana_siblings(readings_by_keb):
    """kanji -> {(kanji reading, first okurigana kana)} over JMdict kebs of one kanji +
    hiragana (閉まる -> 閉: (し, ま)). Used to block a later-start split when another word
    with the same kanji reading starts its okurigana differently: 閉める -> 閉る is the
    allowed short spelling of 閉まる."""
    out = {}
    for k, rs in readings_by_keb.items():
        if len(k) < 2 or not all("ぁ" <= c <= "ゖ" for c in k[1:]) or "ぁ" <= k[0] <= "ゖ":
            continue
        tail = k[1:]
        for r in rs:
            if r.endswith(tail) and len(r) > len(tail):
                out.setdefault(k[0], set()).add((r[:-len(tail)], tail[0]))
    return out


def okurigana_distractors(keb, reading, real_words, known, readings_by_keb, rng, cls=None,
                          siblings=None, tails=None):
    """Distractors for an okurigana item, or [] (fewer than MIN_DISTRACTORS or no unique
    alignment). Sound-alike wrong splits (美くしい) come first when there are any.
    `real_words` supports `in` (every JMdict keb, variant-folded); `known` is
    kanji_readings(...). A candidate that could_spell the reading is never used.
    Sound-alike first-order candidates (boundary shifts) are always kept."""
    segs = align(keb, reading)
    if segs is None:
        return []

    tail = segs[-1][1] if segs[-1][0] == "H" else ""
    head = keb[:len(keb) - len(tail)]

    def later_start(t):
        # same kanji, okurigana = a proper suffix of the answer's (kanji absorbed kana)
        return (tail and t.startswith(head) and len(t) < len(keb)
                and tail.endswith(t[len(head):]) and t[len(head):] != "")

    def ok(t):
        if t == keb or t in real_words or t in KYOYO_FORMS:
            return False
        m = re.match(f"^({_KANJI_CH}+)([ぁ-ゖ]+)$", t)
        if m and any(h != tail and len(h) > len(m.group(2)) and h.endswith(m.group(2))
                     for h in (tails or {}).get(m.group(1), ())):
            return False  # a shortened (許容) spelling of another word: 鳴す (鳴らす)
        if later_start(t):
            if not (later_start_ok(cls, tail) and t == head + tail[1:]):
                return False
            kr = segs[-2][2]
            if any(r == kr and c != tail[0]
                   for r, c in (siblings or {}).get(head[-1], ())):
                return False
        return not could_spell(t, reading, known, readings_by_keb)

    first, second = okurigana_candidates(segs, cls)
    first = [t for t in first if ok(t)]
    rng.shuffle(first)
    alike = [t for t in first if sounds_like(t, reading)]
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
