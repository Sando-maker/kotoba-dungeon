"""Build web/data/zone{0..7}.json from the raw sources.

CLI: py -m tools.build_data   (reads raw/, writes web/data/)

Item format: {id, type, prompt, answer, distractors[3..8] (reading: up to 10), gloss,
hint (writing only)}.
Safety rules (anti-goal #1: a distractor is never actually valid):
- reading: every reading of the keb across ALL JMdict entries is excluded (plus the
  KANJIDIC readings when the keb is a single kanji). The same set bans first-order
  mutations, second-order "decoy" mutations and pool words alike.
- writing: substitutes come from the zone tier's kanji pool, never a variant form or
  accepted alternate spelling (ALT_PAIRS) of the original, and never a string equal
  to a JMdict keb, also after folding variants/alternates (covers homophones).
- kanji_on/kanji_kun: banned = on+kun of the kanji and of every kanji in its
  variant/alternate group, plus the JMdict readings of those lone kanji. Only
  hiragana readings are used (no '-のう', 'ー', katakana unit names); kun readings
  are shown with okurigana in full-width parentheses (の（む）), compared stripped.
- yoji: same substitution rules as writing.
- okurigana (tools/okurigana.py): prompt = reading, answer = the keb; distractors keep
  the kanji and change the okurigana; none is a JMdict keb (variant-folded), none
  could spell the reading with readings the kanji are known to take, none malformed.

Zone sizes (x3, 2026-12): the base selection (reading/writing/yoji, plus kanji items
in zones 6-7) runs exactly as before with cap CAP_X3, so every earlier item keeps its
id and, in zones 0-5, its distractors (zones 6-7 only grow). Zones 1-5 are then
topped up to TARGET_FACTOR x their old size (at most CAP_X3) from a separate rng:
1. kanji_on/kanji_kun for jouyou kanji at their JLPT level (the easiest level whose
   word list first uses them);
2. okurigana items for that level's JLPT words;
3. common (pri-tagged) non-JLPT words whose kanji are all at or below the level
   (reading, writing, okurigana), most frequent first.
Zone 0 gets rule-generated multi-kana items (tools/kana.zone0_string_items).
"""
import json
import random
import re
import sys
from pathlib import Path

from tools.distractors import (
    MAX_DISTRACTORS, kanji_display_distractors, reading_distractors, strip_okurigana,
    writing_distractors, yoji_blank,
)
from tools.kana import zone0_items, zone0_string_items
from tools.okurigana import (
    could_spell, kanji_readings, okurigana_distractors, okurigana_siblings, okurigana_tails,
)
from tools.sources import parse_jlpt_csv, parse_jmdict, parse_kanjidic, valid_readings
from tools.zones import JOUYOU_GRADES, kanji_zone, word_zone

SEED = 20261126
CAP = 4000  # the pre-x3 zone cap: TARGET_FACTOR x min(CAP, base size) is the x3 target
CAP_X3 = 12000
TARGET_FACTOR = 3
EXTRA_SEED = 20261210  # separate rng stream for everything added by the x3 expansion
KANJI_SHARE = 0.4  # max share of kanji_on + kanji_kun items in a zone
YOJI_SHARE = 0.15  # share of the cap reserved for yoji items
PRI_TAGS = {"ichi1", "news1"} | {f"nf{i:02d}" for i in range(1, 25)}
POOL_SAMPLE = 30

# Accepted alternate spellings that are not KANJIDIC variants. Each entry is a
# two-character PAIR (new form, old/alternate form), not a word. Most follow the
# 1956 「同音の漢字による書きかえ」 substitutions (e.g. 坐→座 跨坐式/跨座式,
# 闇→暗 如法闇夜/如法暗夜, 煉→練/錬, 註→注, 廻→回, 歎→嘆, 蹟→跡, 叡→英, 稀→希,
# 綜→総, 輯/蒐→集). Additions of my own, not claimed to be from that list:
# 包繃 / 包庖 (包帯/繃帯, 包丁/庖丁) and 叡睿 (叡 and its variant-like form).
# Each pair is treated like a variant pair: never a substitute for the other, and
# folded together when checking whether a substitution spells a real word.
ALT_PAIRS = [
    "座坐", "暗闇", "錬煉", "練煉", "注註", "回廻", "嘆歎", "跡蹟", "英叡", "叡睿",
    "希稀", "総綜", "集輯", "集蒐", "知智", "編篇", "散撒", "包繃", "包庖",
    "溶熔", "溶鎔", "反叛", "世輿", "賛讃", "選銓", "先尖", "殿澱", "用傭", "略掠",
    "欲慾", "枯涸", "留溜", "広弘", "放抛", "喫吃", "発醗", "途杜", "連聯", "鉱礦",
    "没歿", "両輛", "台颱", "決蹶", "選撰", "差叉", "害碍", "御禦", "格恰", "影翳",
    "唱誦", "憶臆", "屈窟", "欠歇", "退頽", "丁牒", "模摸", "幸倖", "湾彎", "縦竪",
    "郭廓", "激戟", "高昂", "高亢", "回恢", "係繋", "了諒", "食蝕",
]

_KANJI_RE = re.compile("[㐀-䶿一-鿿豈-﫿\U00020000-\U0002fa1f]")


def is_hiragana(s):
    return bool(s) and all("ぁ" <= c <= "ゖ" for c in s)


def tier_of(zone):
    """Substitute-kanji tier: zones 1-5 jouyou only; 6 adds JIS level 1; 7 adds level 2."""
    return zone if zone in (6, 7) else 1


def in_tier(k, tier):
    if k["grade"] in JOUYOU_GRADES:
        return True
    z = kanji_zone(k)
    return z is not None and z <= tier


def tier_maps(kanji):
    """{tier: (kanji_by_on, on_by_kanji, kanji_by_radical)} for tiers 1, 6, 7."""
    maps = {}
    for tier in (1, 6, 7):
        kby, oby, rad = {}, {}, {}
        for lit in sorted(kanji):
            k = kanji[lit]
            if not in_tier(k, tier):
                continue
            if k["on"]:
                oby[lit] = list(k["on"])
            for on in k["on"]:
                kby.setdefault(on, []).append(lit)
            rad.setdefault(k["radical"], []).append(k)
        maps[tier] = (kby, oby, rad)
    return maps


def variant_groups(kanji, extra_pairs=()):
    """kanji -> set of all kanji linked to it by variant references or `extra_pairs`
    (either direction, transitively). Over-linking only removes substitutes, which
    is the safe side."""
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    links = [(lit, v) for lit in sorted(kanji) for v in kanji[lit].get("variants", ())]
    links += [(p[0], p[1]) for p in extra_pairs]
    for x, y in links:
        a, b = find(x), find(y)
        if a != b:
            parent[max(a, b)] = min(a, b)
    groups = {}
    for x in list(parent):
        groups.setdefault(find(x), set()).add(x)
    return {x: groups[find(x)] - {x} for x in parent}


def lexicon(entries):
    """(readings_by_keb, kebs_by_reading, all_kebs) unioned over every entry."""
    readings_by_keb, kebs_by_reading = {}, {}
    for e in entries:
        for keb in e["kebs"]:
            for r in valid_readings(e, keb):
                readings_by_keb.setdefault(keb, set()).add(r)
                kebs_by_reading.setdefault(r, set()).add(keb)
    return readings_by_keb, kebs_by_reading, set(readings_by_keb)


class _KebSet:
    """`w in kebs` is true if w is a JMdict keb, or equals one after folding every
    kanji to its variant/alternate group representative (跨坐式 ~ 跨座式)."""

    def __init__(self, kebs, groups):
        self.kebs = kebs
        self.rep = {x: min(g | {x}) for x, g in groups.items()}
        self.folded = {self.fold(k) for k in kebs}

    def fold(self, w):
        return "".join(self.rep.get(c, c) for c in w)

    def __contains__(self, w):
        return w in self.kebs or self.fold(w) in self.folded


_OKURI_KEB_RE = re.compile("^(.)([ぁ-ゖ]+)$")


def okurigana_index(readings_by_keb):
    """kanji -> readings of JMdict kebs written as that one kanji + hiragana okurigana
    (観せる -> みせる), plus each reading's stem when the reading ends with the
    okurigana (みせる minus せる -> み)."""
    index = {}
    for keb, readings in readings_by_keb.items():
        m = _OKURI_KEB_RE.match(keb)
        if not m or not _KANJI_RE.match(m.group(1)):
            continue
        out = index.setdefault(m.group(1), set())
        okuri = m.group(2)
        for r in readings:
            out.add(r)
            if r.endswith(okuri) and len(r) > len(okuri):
                out.add(r[:-len(okuri)])
    return index


def kanji_banned_readings(lit, kanji, groups, readings_by_keb, okuri=None):
    """Readings valid for the kanji `lit`: KANJIDIC on+kun of it and of its
    variant/alternate group, the JMdict readings of those kanji as lone kebs, and
    (via `okuri`, from okurigana_index) readings of kanji+okurigana kebs."""
    banned = set()
    for x in {lit} | set(groups.get(lit, ())):
        if x in kanji:
            banned |= set(kanji[x]["on"]) | set(kanji[x]["kun"])
        banned |= set(readings_by_keb.get(x, ()))
        if okuri:
            banned |= okuri.get(x, set())
    return banned


def reading_valid_set(keb, readings_by_keb, kanji, groups=None, okuri=None):
    """Readings never offered as wrong answers for `keb`: every JMdict reading of it
    and, for a lone kanji, everything kanji_banned_readings bans."""
    valid = set(readings_by_keb.get(keb, ()))
    if len(keb) == 1 and keb in kanji:
        valid |= kanji_banned_readings(keb, kanji, groups or {}, readings_by_keb, okuri)
    return valid


def usable_kanji_readings(k, kind):
    """Display forms of k's readings of `kind` that may be shown: hiragana only
    (drops '-のう', 'だーす', katakana unit names). Kun keep okurigana as の（む）."""
    if kind == "on":
        return [r for r in k["on"] if is_hiragana(r)]
    disp = k.get("kun_display") or k["kun"]
    return [d for s, d in zip(k["kun"], disp) if is_hiragana(s)]


def _first_valid_reading(entry, keb):
    for r in entry["rebs"]:
        if not r["restr"] or keb in r["restr"]:
            return r["text"]
    return None


def _gloss(parts):
    return "; ".join(parts[:3])


class _Pool:
    """Reading answers of one zone, bucketed for cheap sampling."""

    def __init__(self, readings):
        self.by_first_len, self.by_len = {}, {}
        for r in dict.fromkeys(readings):
            self.by_first_len.setdefault((r[0], len(r)), []).append(r)
            self.by_len.setdefault(len(r), []).append(r)

    def sample(self, answer, rng):
        n = len(answer)
        same_first = [r for L in (n - 1, n, n + 1)
                      for r in self.by_first_len.get((answer[0], L), ())]
        near = [r for L in (n - 1, n, n + 1) for r in self.by_len.get(L, ())]
        pick = rng.sample(same_first, min(POOL_SAMPLE, len(same_first)))
        pick += rng.sample(near, min(POOL_SAMPLE, len(near)))
        return pick


def _word_candidates(entries, jlpt, kanji):
    """Yield (zone, pri, kind, entry, keb, reading) in entry order."""
    for e in entries:
        if not e["kebs"]:
            continue
        keb = e["kebs"][0]
        if not _KANJI_RE.search(keb):
            continue
        zone = word_zone(e, keb, jlpt, kanji)
        if zone is None:
            continue
        pri = bool(e["pri"] & PRI_TAGS)
        if "yoji" in e["misc"] and len(keb) == 4 and all(_KANJI_RE.match(c) for c in keb):
            yield zone, pri, "yoji", e, keb, None
        if "uk" in e["misc"]:
            continue
        reading = _first_valid_reading(e, keb)
        if not is_hiragana(reading):
            continue
        yield zone, pri, "reading", e, keb, reading
        yield zone, pri, "writing", e, keb, reading


def _select(cands, rng, cap, kanji_share=KANJI_SHARE):
    """cands: [(pri, item)]. Pri first, rest in seeded-shuffle order; kanji items
    capped at kanji_share of the zone; up to YOJI_SHARE of the cap is reserved for
    yoji so pri-tagged words cannot crowd them out (more yoji may still compete
    for the remaining slots)."""
    cands = list(cands)
    rng.shuffle(cands)
    cands.sort(key=lambda c: not c[0])  # stable: keeps shuffle order within groups
    kinds = ["k" if it["type"].startswith("kanji_") else "y" if it["type"] == "yoji"
             else "o" for _, it in cands]
    n_kanji, n_yoji = kinds.count("k"), kinds.count("y")
    n_rest = len(cands) - n_kanji  # yoji + other
    k_take = min(n_kanji, int(kanji_share * cap),
                 int(min(n_rest, cap) * kanji_share / (1 - kanji_share))
                 if kanji_share < 1 else n_kanji)
    y_res = min(n_yoji, int(YOJI_SHARE * cap), cap - k_take)
    o_take = min(n_rest - y_res, cap - k_take - y_res)  # yoji beyond the reserve count here
    out, kc, yc, oc = [], 0, 0, 0
    for (_, it), kind in zip(cands, kinds):
        if kind == "k":
            if kc < k_take:
                out.append(it)
                kc += 1
        elif kind == "y" and yc < y_res:
            out.append(it)
            yc += 1
        elif oc < o_take:
            out.append(it)
            oc += 1
    return out


def _word_item(ctx, zone, kind, e, keb, reading, rng):
    """One reading / writing / yoji item, or None (no hint / fewer than 3 distractors)."""
    kby, oby, _ = ctx["maps"][tier_of(zone)]
    variants, readings_by_keb = ctx["variants"], ctx["readings_by_keb"]
    gloss = _gloss(e["glosses"])
    seq = e["seq"]
    if kind == "reading":
        d = reading_distractors(reading,
                                reading_valid_set(keb, readings_by_keb, ctx["kanji"], variants,
                                                  ctx["okuri"]),
                                ctx["pools"][zone].sample(reading, rng), rng)
        item = {"id": f"w:{seq}:{keb}:r", "type": "reading", "prompt": keb,
                "answer": reading, "distractors": d, "gloss": gloss}
    elif kind == "writing":
        homophones = ctx["kebs_by_reading"].get(reading, set())
        d = writing_distractors(keb, reading, kby, ctx["real_words"], rng, oby, variants)
        d = [x for x in d if x not in homophones]
        item = {"id": f"w:{seq}:{keb}:w", "type": "writing", "prompt": reading,
                "answer": keb, "distractors": d, "gloss": gloss,
                "hint": e["glosses"][0] if e["glosses"] else ""}
        if not item["hint"]:
            return None
    else:
        # all JMdict kebs (superset of the yoji), folded: no substitution may spell a real word
        r = yoji_blank(keb, kby, ctx["real_words"], rng, oby, variants)
        if r is None:
            return None
        prompt, answer, d = r
        item = {"id": f"y:{seq}:{keb}", "type": "yoji", "prompt": prompt,
                "answer": answer, "distractors": d, "gloss": gloss}
    return item if len(item["distractors"]) >= 3 else None


SEARCH_ONLY = {"sK", "rK", "oK", "iK"}  # JMdict ke_inf: never shown as a correct spelling
_WORD_CHARS_RE = re.compile("^[㐀-䶿一-鿿豈-﫿\U00020000-\U0002fa1fぁ-ゖァ-ヺー々]+$")


def search_only(e, keb):
    """Is `keb` a search-only / rare / outdated / irregular kanji form of entry e?"""
    return bool(set(e.get("ke_inf", {}).get(keb, ())) & SEARCH_ONLY)


_SIMPLE_OKURI_RE = re.compile("^[㐀-䶿一-鿿豈-﫿\U00020000-\U0002fa1f]+([ぁ-ゖ]+)$")
_NA_TAIL_RE = re.compile("(か|た)$")  # 静か, 明らか, 鮮やか, 新た
_I2U = dict(zip("いきぎしちにひびみり", "うくぐすつぬふぶむる"))


def verb_kebs(entries):
    """Every keb of an entry with a verb part of speech (v1, v5*, vk, vs-s ...)."""
    return {k for e in entries if any(p.startswith("v") and p != "vs" for p in e.get("pos", ()))
            for k in e["kebs"]}


def okurigana_class(e, keb, verbs):
    """Which okurigana word class `keb` is, or None if it is not one to quiz:
    one kanji run + trailing hiragana, and a verb ("v1" for ichidan, "v"), an
    i-adjective ("shii" when the okurigana is exactly しい, else "adj"), a na-adjective
    stem ending in か/た (静か, 明らか, 新た), or a noun derived from a verb (休み <- 休む,
    考え <- 考える). Particles, phrases, kana parts of nouns (実は, 奥さん, 花びら) fail."""
    m = _SIMPLE_OKURI_RE.match(keb)
    if not m:
        return None
    tail, stem = m.group(1), keb[:m.start(1)]
    pos = e.get("pos", set())
    if "exp" in pos or tail[0] in "をは":
        return None  # phrases: 気をつける
    if "v1" in pos:
        return "v1"
    if any(p.startswith("v") and p != "vs" for p in pos):
        return "v"
    if "adj-i" in pos:
        return "shii" if tail == "しい" else "adj"
    if "adj-na" in pos and _NA_TAIL_RE.search(tail):
        return "adj"
    if pos & {"n", "n-adv", "n-suf"}:
        verb_forms = {stem + tail + "る"}
        if tail[-1] in _I2U:
            verb_forms.add(stem + tail[:-1] + _I2U[tail[-1]])
        if verb_forms & verbs:
            return "noun"
    return None


def _okurigana_item(ctx, e, keb, reading, rng):
    """Okurigana item for a keb like 食べる (see okurigana_class; jouyou kanji only), or
    None. Skipped when the reading model cannot even spell the answer (irregular
    readings: the could_spell guard would be meaningless there), for search-only kebs,
    or without an English gloss for the hint."""
    if not e["glosses"] or search_only(e, keb) or "uk" in e["misc"]:
        return None
    cls = okurigana_class(e, keb, ctx["verbs"])
    if cls is None:
        return None
    ks = _KANJI_RE.findall(keb)
    if any(c not in ctx["kanji"] or ctx["kanji"][c]["grade"] not in JOUYOU_GRADES
           for c in ks):
        return None  # 其れから: non-jouyou kanji, normally written in kana
    if not could_spell(keb, reading, ctx["known"], ctx["readings_by_keb"]):
        return None
    d = okurigana_distractors(keb, reading, ctx["real_words"], ctx["known"],
                              ctx["readings_by_keb"], rng, cls, ctx["siblings"],
                              ctx["tails"])
    if len(d) < 3:
        return None
    return {"id": f"o:{e['seq']}:{keb}", "type": "okurigana", "prompt": reading,
            "answer": keb, "distractors": d, "gloss": _gloss(e["glosses"]),
            "hint": e["glosses"][0]}


SHORT_KANJI = 2
_VOICED_KANA = set("がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ")


def _marks(s):
    """question.js `marks`: kana count (parentheses dropped) + dakuten/handakuten."""
    s = strip_okurigana(s)
    return len(s) + sum(c in _VOICED_KANA for c in s)


def _kanji_item(ctx, lit, kind, tier, rng, level_pool=None):
    """kanji_on / kanji_kun item for `lit` with same-radical distractors (tier pool).
    `level_pool` (kanji literals, JLPT zones only) tops the list up to MAX_DISTRACTORS
    with readings of other kanji of the same level when the radical gives too few: a
    small pool leaves the mixer in question.js no way to hide a plain answer."""
    kanji = ctx["kanji"]
    k = kanji[lit]
    usable = usable_kanji_readings(k, kind)
    if not usable:
        return None
    same_radical = ctx["maps"][tier][2].get(k["radical"], [])
    banned = kanji_banned_readings(lit, kanji, ctx["variants"], ctx["readings_by_keb"],
                                   ctx["okuri"])
    pool = [r for other in same_radical if other["literal"] != lit
            for r in usable_kanji_readings(other, kind)]
    d = kanji_display_distractors(pool, banned, rng)
    if level_pool is not None and len(d) < MAX_DISTRACTORS:
        more = [r for other in level_pool if other != lit
                for r in usable_kanji_readings(kanji[other], kind)]
        taken = banned | {strip_okurigana(x) for x in d}
        extra = kanji_display_distractors(more, taken, rng)
        d = d + extra[:MAX_DISTRACTORS - len(d)]
    if level_pool is not None:
        # Short answers (み, な（み）) are the plainest choice unless some distractors are
        # as plain: make sure up to SHORT_KANJI of them are (same-level readings).
        m = _marks(usable[0])
        have = [x for x in d if _marks(x) <= m]
        if len(have) < SHORT_KANJI:
            taken = banned | {strip_okurigana(x) for x in d}
            short = [r for other in level_pool if other != lit
                     for r in usable_kanji_readings(kanji[other], kind) if _marks(r) <= m]
            short = kanji_display_distractors(short, taken, rng) or \
                list(dict.fromkeys(r for r in short if strip_okurigana(r) not in taken))
            short = short[:SHORT_KANJI - len(have)]
            if short:
                keep = [x for x in d if x not in have][:MAX_DISTRACTORS - len(have) - len(short)]
                d = have + short + keep
    if len(d) < 3:
        return None
    return {"id": f"k:{lit}:{kind}", "type": f"kanji_{kind}", "prompt": lit,
            "answer": usable[0], "distractors": d, "gloss": _gloss(k["meanings"])}


def _word_levels(entries, jlpt, kanji):
    """Jouyou kanji -> sorted zones (1-5) of the JLPT words (first keb) that use it."""
    out = {}
    for e in entries:
        level = jlpt.get(e["seq"])
        if level is None or not e["kebs"]:
            continue
        for ch in set(_KANJI_RE.findall(e["kebs"][0])):
            if ch in kanji and kanji[ch]["grade"] in JOUYOU_GRADES:
                out.setdefault(ch, []).append(6 - level)
    return {k: sorted(v) for k, v in out.items()}


def jlpt_kanji_levels(entries, jlpt, kanji):
    """Jouyou kanji -> zone 1-5. KANJIDIC's (pre-2010) JLPT level decides: 4 -> N5 (zone
    1), 3 -> N4 (2), 2 -> N3 if the median JLPT word using it is N3 or easier, else N2
    (zone 3 / 4), 1 or none -> N1 (5). The easiest word list alone would put 麗/椅/鍵 in
    N5 (綺麗, 椅子)."""
    words = _word_levels(entries, jlpt, kanji)
    out = {}
    for lit, k in kanji.items():
        if k["grade"] not in JOUYOU_GRADES:
            continue
        old = k.get("jlpt")
        if old == 4:
            out[lit] = 1
        elif old == 3:
            out[lit] = 2
        elif old == 2:
            ws = words.get(lit)
            out[lit] = 3 if ws and ws[(len(ws) - 1) // 2] <= 3 else 4
        else:
            out[lit] = 5
    return out


def _freq_rank(e):
    """Smaller = more frequent: nfXX rank, else 49 for other priority tags."""
    ranks = [int(p[2:]) for p in e["pri"] if p.startswith("nf") and p[2:].isdigit()]
    return min(ranks) if ranks else 49


HIGH_FREQ = {"ichi1", "spec1", "spec2"}
EXTRA_SHIFT = 1      # non-JLPT words go one zone above their hardest kanji (白書: not N5)
NEWS_ONLY_SHIFT = 2  # news-only common words two zones above (答弁, 次官); max zone 5


def _extra_words(entries, jlpt, levels):
    """(zone, entry, keb, reading) for common non-JLPT words: first keb has kanji, only
    kanji/kana (no digits: １２月), every kanji has a JLPT level (so jouyou), not uk /
    yoji / search-only / kana reading. ichi1 or spec1/2 words go EXTRA_SHIFT zones above
    their hardest kanji; news-only words (news1 / nfXX without those) NEWS_ONLY_SHIFT
    zones above (答弁, 次官 are not N5 words); anything else is skipped. Most frequent first
    (high-frequency tier, then nf rank). These words get no zone from word_zone
    (all-jouyou, not JLPT, not yoji), so their ids are new."""
    out = []
    for e in entries:
        if e["seq"] in jlpt or not e["kebs"] or "uk" in e["misc"] or "yoji" in e["misc"]:
            continue
        pri = e["pri"]
        if pri & HIGH_FREQ:
            tier, shift = 0, EXTRA_SHIFT
        elif pri & PRI_TAGS:
            tier, shift = 1, NEWS_ONLY_SHIFT
        else:
            continue
        keb = e["kebs"][0]
        if search_only(e, keb) or not _WORD_CHARS_RE.match(keb):
            continue
        ks = _KANJI_RE.findall(keb)
        if not ks or any(c not in levels for c in ks):
            continue
        reading = _first_valid_reading(e, keb)
        if not is_hiragana(reading):
            continue
        z = min(5, max(levels[c] for c in ks) + shift)
        out.append(((tier, _freq_rank(e), e["seq"]), z, e, keb, reading))
    out.sort(key=lambda x: x[0])
    return [(z, e, keb, r) for _, z, e, keb, r in out]


def _expand(ctx, zones, entries, jlpt, seed):
    """Top zones 0-5 up to their x3 targets (see module doc). Only appends."""
    rng = random.Random(seed)
    kanji = ctx["kanji"]
    levels = jlpt_kanji_levels(entries, jlpt, kanji)
    old = {z: min(CAP, len(items)) for z, items in zones.items()}
    target = {z: min(CAP_X3, TARGET_FACTOR * old[z]) for z in zones}

    zones[0] = zones[0] + zone0_string_items(rng)
    zones[0] = zones[0][:target[0]]

    adds = {z: [] for z in range(1, 6)}
    by_level = {}
    for lit in sorted(levels):
        by_level.setdefault(levels[lit], []).append(lit)
    for lit in sorted(levels):
        for kind in ("on", "kun"):
            it = _kanji_item(ctx, lit, kind, 1, rng, by_level[levels[lit]])
            if it is not None:
                adds[levels[lit]].append(it)
    for e in entries:
        level = jlpt.get(e["seq"])
        if level is None or not e["kebs"] or "uk" in e["misc"]:
            continue
        keb = e["kebs"][0]
        reading = _first_valid_reading(e, keb)
        if not is_hiragana(reading) or not _WORD_CHARS_RE.match(keb):
            continue
        it = _okurigana_item(ctx, e, keb, reading, rng)
        if it is not None:
            adds[6 - level].append(it)
    for z in adds:
        zones[z] = zones[z] + adds[z][:max(0, target[z] - len(zones[z]))]

    for z, e, keb, reading in _extra_words(entries, jlpt, levels):
        if len(zones[z]) >= target[z]:
            continue
        for kind in ("reading", "writing", "okurigana"):
            if len(zones[z]) >= target[z]:
                break
            if kind == "okurigana":
                it = _okurigana_item(ctx, e, keb, reading, rng)
            else:
                it = _word_item(ctx, z, kind, e, keb, reading, rng)
            if it is not None:
                zones[z].append(it)
    return zones


def _clone(rng):
    r = random.Random()
    r.setstate(rng.getstate())
    return r


def _search_only_item(it, by_seq):
    if not it["id"].startswith(("w:", "y:", "o:")):
        return False
    _, seq, keb = it["id"].split(":")[:3]
    e = by_seq.get(int(seq))
    return e is not None and search_only(e, keb)


def build_items(kanji, entries, jlpt, seed=SEED, cap=CAP_X3, kanji_share=KANJI_SHARE,
                expand=True):
    """Return {zone: [item]} for zones 0..7 (expand=False: the base selection only)."""
    rng = random.Random(seed)
    maps = tier_maps(kanji)
    variants = variant_groups(kanji, ALT_PAIRS)
    readings_by_keb, kebs_by_reading, all_kebs = lexicon(entries)
    real_words = _KebSet(all_kebs, variants)
    okuri = okurigana_index(readings_by_keb)

    word_cands = list(_word_candidates(entries, jlpt, kanji))
    pools = {}
    for zone, _, kind, _, _, reading in word_cands:
        if kind == "reading":
            pools.setdefault(zone, []).append(reading)
    pools = {z: _Pool(rs) for z, rs in pools.items()}

    ctx = {"maps": maps, "variants": variants, "readings_by_keb": readings_by_keb,
           "kebs_by_reading": kebs_by_reading, "real_words": real_words, "okuri": okuri,
           "kanji": kanji, "pools": pools}
    cands = {z: [] for z in range(8)}
    for zone, pri, kind, e, keb, reading in word_cands:
        item = _word_item(ctx, zone, kind, e, keb, reading, rng)
        if item is not None:
            cands[zone].append((pri, item))

    for lit in sorted(kanji):
        zone = kanji_zone(kanji[lit])
        if zone not in (6, 7):
            continue
        for kind in ("on", "kun"):
            it = _kanji_item(ctx, lit, kind, tier_of(zone), rng)
            if it is not None:
                cands[zone].append((False, it))

    zones = {0: zone0_items(rng)[:cap]}
    for z in range(1, 8):
        seen, uniq = set(), []
        for pri, it in cands[z]:
            if it["id"] not in seen:
                seen.add(it["id"])
                uniq.append((pri, it))
        pre = {it["id"] for it in _select(uniq, _clone(rng), CAP, kanji_share)}
        zones[z] = _select(uniq, rng, cap, kanji_share)
        # items the old 4,000 cap left out are new: no digit kebs there (１０分)
        zones[z] = [it for it in zones[z] if it["id"] in pre
                    or not it["id"].startswith(("w:", "y:"))
                    or _WORD_CHARS_RE.match(it["id"].split(":")[2])]
    # Search-only spellings (居らっしゃる, 間誤付く: JMdict ke_inf sK/rK/oK/iK) are never a
    # correct answer. Dropped after selection so the rng stream, and every other item,
    # stays exactly as before.
    by_seq = {e["seq"]: e for e in entries}
    for z in range(1, 8):
        zones[z] = [it for it in zones[z] if not _search_only_item(it, by_seq)]
    if expand:
        ctx["verbs"] = verb_kebs(entries)
        ctx["siblings"] = okurigana_siblings(readings_by_keb)
        ctx["tails"] = okurigana_tails(all_kebs)
        ctx["known"] = kanji_readings(kanji, readings_by_keb, okuri)
        zones = _expand(ctx, zones, entries, jlpt, seed + EXTRA_SEED)
    return zones


def _find(raw, patterns):
    for pat in patterns:
        hits = sorted(raw.glob(pat))
        if hits:
            return hits[0]
    raise FileNotFoundError(f"none of {patterns} in {raw}")


def load_raw(raw_dir):
    raw = Path(raw_dir)
    kanji = parse_kanjidic(_find(raw, ["kanjidic2.xml.gz", "kanjidic2*.xml*"]))
    entries = parse_jmdict(_find(raw, ["JMdict_e.gz", "JMdict_e*", "jmdict*.xml*"]))
    jlpt = parse_jlpt_csv(raw / "jlpt" if (raw / "jlpt").is_dir() else raw)
    return kanji, entries, jlpt


def build(raw_dir, out_dir, seed=SEED):
    """Parse raw_dir, write out_dir/zone{0..7}.json, return {zone: item count}."""
    kanji, entries, jlpt = load_raw(raw_dir)
    zones = build_items(kanji, entries, jlpt, seed=seed)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for z, items in zones.items():
        (out / f"zone{z}.json").write_text(
            json.dumps({"zone": z, "items": items}, ensure_ascii=False,
                       separators=(",", ":")),
            encoding="utf-8")
    return {z: len(items) for z, items in zones.items()}


def main():
    root = Path(__file__).resolve().parent.parent
    out = root / "web" / "data"
    counts = build(root / "raw", out)
    total = 0
    for z, n in counts.items():
        data = json.loads((out / f"zone{z}.json").read_text(encoding="utf-8"))
        types = {}
        for it in data["items"]:
            types[it["type"]] = types.get(it["type"], 0) + 1
        size = (out / f"zone{z}.json").stat().st_size
        total += size
        print(f"zone {z}: {n:5d} items  {size / 1e6:6.2f} MB  {types}")
    print(f"total {total / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
