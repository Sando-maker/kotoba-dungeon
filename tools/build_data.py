"""Build web/data/zone{0..7}.json from the raw sources.

CLI: py -m tools.build_data   (reads raw/, writes web/data/)

Item format: {id, type, prompt, answer, distractors[3..8], gloss, hint (writing only)}.
Safety rules (anti-goal #1: a distractor is never actually valid):
- reading: every reading of the keb across ALL JMdict entries is excluded (plus the
  KANJIDIC readings when the keb is a single kanji).
- writing: substitutes come from the zone tier's kanji pool, never a variant form of
  the original, and never a string that is a JMdict keb (covers homophones).
- kanji_on/kanji_kun: every on and kun reading of the kanji is excluded.
- yoji: a substitution that forms any JMdict keb is excluded.
"""
import json
import random
import re
import sys
from pathlib import Path

from tools.distractors import (
    kanji_reading_distractors, reading_distractors, writing_distractors, yoji_blank,
)
from tools.kana import zone0_items
from tools.sources import parse_jlpt_csv, parse_jmdict, parse_kanjidic, valid_readings
from tools.zones import JOUYOU_GRADES, kanji_zone, word_zone

SEED = 20261126
CAP = 4000
KANJI_SHARE = 0.4  # max share of kanji_on + kanji_kun items in a zone
YOJI_SHARE = 0.15  # share of the cap reserved for yoji items
PRI_TAGS = {"ichi1", "news1"} | {f"nf{i:02d}" for i in range(1, 25)}
POOL_SAMPLE = 30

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


def variant_groups(kanji):
    """kanji -> set of all kanji linked to it by variant references (either direction,
    transitively). Over-linking only removes substitutes, which is the safe side."""
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for lit in sorted(kanji):
        for v in kanji[lit].get("variants", ()):
            a, b = find(lit), find(v)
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


def reading_valid_set(keb, readings_by_keb, kanji):
    """Readings never offered as wrong answers for `keb`: every JMdict reading of it
    and, for a lone kanji, every KANJIDIC on/kun reading too."""
    valid = set(readings_by_keb.get(keb, ()))
    if len(keb) == 1 and keb in kanji:
        valid |= set(kanji[keb]["on"]) | set(kanji[keb]["kun"])
    return valid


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


def _select(cands, rng, cap):
    """cands: [(pri, item)]. Pri first, rest in seeded-shuffle order; kanji items
    capped at KANJI_SHARE of the zone; up to YOJI_SHARE of the cap is reserved for
    yoji so pri-tagged words cannot crowd them out (more yoji may still compete
    for the remaining slots)."""
    cands = list(cands)
    rng.shuffle(cands)
    cands.sort(key=lambda c: not c[0])  # stable: keeps shuffle order within groups
    kinds = ["k" if it["type"].startswith("kanji_") else "y" if it["type"] == "yoji"
             else "o" for _, it in cands]
    n_kanji, n_yoji = kinds.count("k"), kinds.count("y")
    n_rest = len(cands) - n_kanji  # yoji + other
    k_take = min(n_kanji, int(KANJI_SHARE * cap),
                 int(min(n_rest, cap) * KANJI_SHARE / (1 - KANJI_SHARE)))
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


def build_items(kanji, entries, jlpt, seed=SEED, cap=CAP):
    """Return {zone: [item]} for zones 0..7."""
    rng = random.Random(seed)
    maps = tier_maps(kanji)
    variants = variant_groups(kanji)
    readings_by_keb, kebs_by_reading, all_kebs = lexicon(entries)

    word_cands = list(_word_candidates(entries, jlpt, kanji))
    pools = {}
    for zone, _, kind, _, _, reading in word_cands:
        if kind == "reading":
            pools.setdefault(zone, []).append(reading)
    pools = {z: _Pool(rs) for z, rs in pools.items()}

    cands = {z: [] for z in range(8)}
    for zone, pri, kind, e, keb, reading in word_cands:
        kby, oby, _ = maps[tier_of(zone)]
        gloss = _gloss(e["glosses"])
        seq = e["seq"]
        if kind == "reading":
            d = reading_distractors(reading, reading_valid_set(keb, readings_by_keb, kanji),
                                    pools[zone].sample(reading, rng), rng)
            item = {"id": f"w:{seq}:{keb}:r", "type": "reading", "prompt": keb,
                    "answer": reading, "distractors": d, "gloss": gloss}
        elif kind == "writing":
            homophones = kebs_by_reading.get(reading, set())
            d = writing_distractors(keb, reading, kby, all_kebs, rng, oby, variants)
            d = [x for x in d if x not in homophones]
            item = {"id": f"w:{seq}:{keb}:w", "type": "writing", "prompt": reading,
                    "answer": keb, "distractors": d, "gloss": gloss,
                    "hint": e["glosses"][0] if e["glosses"] else ""}
            if not item["hint"]:
                continue
        else:
            # all_kebs is a superset of the yoji kebs: no substitution may form any real word
            r = yoji_blank(keb, kby, all_kebs, rng, oby, variants)
            if r is None:
                continue
            prompt, answer, d = r
            item = {"id": f"y:{seq}:{keb}", "type": "yoji", "prompt": prompt,
                    "answer": answer, "distractors": d, "gloss": gloss}
        if len(item["distractors"]) >= 3:
            cands[zone].append((pri, item))

    for lit in sorted(kanji):
        k = kanji[lit]
        zone = kanji_zone(k)
        if zone not in (6, 7):
            continue
        same_radical = maps[tier_of(zone)][2].get(k["radical"], [])
        for kind in ("on", "kun"):
            if not k[kind]:
                continue
            d = kanji_reading_distractors(k, same_radical, rng, kind)
            if len(d) < 3:
                continue
            cands[zone].append((False, {
                "id": f"k:{lit}:{kind}", "type": f"kanji_{kind}", "prompt": lit,
                "answer": k[kind][0], "distractors": d, "gloss": _gloss(k["meanings"])}))

    zones = {0: zone0_items(rng)[:cap]}
    for z in range(1, 8):
        seen, uniq = set(), []
        for pri, it in cands[z]:
            if it["id"] not in seen:
                seen.add(it["id"])
                uniq.append((pri, it))
        zones[z] = _select(uniq, rng, cap)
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
