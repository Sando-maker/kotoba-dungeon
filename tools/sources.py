"""Parsers for the raw data sources (KANJIDIC2, JMdict_e, JLPT vocab CSVs).

All parsers accept plain or gzip-compressed files.
"""
import csv
import gzip
import re
import xml.etree.ElementTree as ET
from pathlib import Path


def _open_text(path):
    path = Path(path)
    if path.suffix == ".gz":
        return gzip.open(path, "rt", encoding="utf-8")
    return open(path, "rt", encoding="utf-8")


def _kata_to_hira(s):
    return "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in s)


_VARIANT_TYPES = {"jis208", "jis212", "jis213", "ucs"}


def parse_kanjidic(path):
    """Return {literal: {literal, grade, jlpt, jis_row, radical, on, kun, kun_display,
    meanings, variants}} (jlpt: KANJIDIC's pre-2010 level 4..1, or None).

    `kun` is stripped of '.'/'-' (ひ.る -> ひる); `kun_display` is parallel to it and
    keeps the okurigana boundary as full-width parentheses (ひ（る）).

    `variants` lists the literals named by <misc><variant> (jis208/jis212/jis213/ucs),
    resolved through the codepoints of characters in the same file; unresolvable
    references are dropped. Only the direction stated in the file is recorded.
    """
    result = {}
    code_to_literal = {}
    variant_refs = {}
    with _open_text(path) as f:
        for _, elem in ET.iterparse(f):
            if elem.tag != "character":
                continue
            literal = elem.findtext("literal")
            grade = elem.findtext("misc/grade")
            kd_jlpt = elem.findtext("misc/jlpt")
            jis_row = None
            for cp in elem.findall("codepoint/cp_value"):
                code_to_literal[(cp.get("cp_type"), cp.text.lower())] = literal
                if cp.get("cp_type") == "jis208":
                    # real format is "plane-row-cell", e.g. "1-64-90"
                    jis_row = int(cp.text.split("-")[-2])
            radical = 0
            for rv in elem.findall("radical/rad_value"):
                if rv.get("rad_type") == "classical":
                    radical = int(rv.text)
            on, kun, kun_display, meanings = [], [], [], []
            for r in elem.findall("reading_meaning/rmgroup/reading"):
                if r.get("r_type") == "ja_on":
                    v = _kata_to_hira(r.text)
                    if v not in on:
                        on.append(v)
                elif r.get("r_type") == "ja_kun":
                    raw = r.text.replace("-", "")
                    v = raw.replace(".", "")
                    if v and v not in kun:
                        kun.append(v)
                        stem, dot, okuri = raw.partition(".")
                        kun_display.append(f"{stem}（{okuri}）" if dot else raw)
            for m in elem.findall("reading_meaning/rmgroup/meaning"):
                if m.get("m_lang") is None:
                    meanings.append(m.text)
            variant_refs[literal] = [
                (v.get("var_type"), v.text.lower())
                for v in elem.findall("misc/variant")
                if v.get("var_type") in _VARIANT_TYPES
            ]
            result[literal] = {
                "literal": literal,
                "grade": int(grade) if grade else None,
                "jlpt": int(kd_jlpt) if kd_jlpt else None,  # old 4-level JLPT (4 easiest)
                "jis_row": jis_row,
                "radical": radical,
                "on": on,
                "kun": kun,
                "kun_display": kun_display,
                "meanings": meanings,
                "variants": [],
            }
            elem.clear()
    for literal, refs in variant_refs.items():
        out = result[literal]["variants"]
        for ref in refs:
            v = code_to_literal.get(ref)
            if v is not None and v != literal and v not in out:
                out.append(v)
    return result


_ENTITY_RE = re.compile(r"&([A-Za-z][\w-]*);")
_XML_ENTITIES = {"amp", "lt", "gt", "quot", "apos"}


def _jmdict_lines(f):
    """Yield lines without the DTD; &yoji; style entities become their bare name."""
    in_dtd = False
    for line in f:
        if line.startswith("<!DOCTYPE"):
            in_dtd = True
        if in_dtd:
            if line.strip() == "]>":
                in_dtd = False
            continue
        yield _ENTITY_RE.sub(
            lambda m: m.group(0) if m.group(1) in _XML_ENTITIES else m.group(1), line
        )


def parse_jmdict(path):
    """Return list of {seq, kebs, rebs[{text, restr}], glosses, misc, pri, pos, ke_inf}.

    pos: part-of-speech entity names of all senses (v1, v5r, adj-i, n, ...);
    ke_inf: {keb: {info names}} for kebs with <ke_inf> (sK search-only, rK rare, ...)."""
    entries = []
    parser = ET.XMLPullParser(["end"])
    with _open_text(path) as f:
        for line in _jmdict_lines(f):
            parser.feed(line)
            for _, elem in parser.read_events():
                if elem.tag != "entry":
                    continue
                pri = {p.text for p in elem.findall("k_ele/ke_pri")}
                pri |= {p.text for p in elem.findall("r_ele/re_pri")}
                entries.append({
                    "seq": int(elem.findtext("ent_seq")),
                    "kebs": [k.text for k in elem.findall("k_ele/keb")],
                    "rebs": [
                        {"text": r.findtext("reb"),
                         "restr": [x.text for x in r.findall("re_restr")]}
                        for r in elem.findall("r_ele")
                    ],
                    "glosses": [g.text for g in elem.findall("sense/gloss")],
                    "misc": {m.text for m in elem.findall("sense/misc")},
                    "pri": pri,
                    "pos": {p.text for p in elem.findall("sense/pos")},
                    "ke_inf": {k.findtext("keb"): {i.text for i in k.findall("ke_inf")}
                               for k in elem.findall("k_ele") if k.findall("ke_inf")},
                })
                elem.clear()
    return entries


def valid_readings(entry, keb):
    """All readings valid for this written form (no restr, or restr listing keb)."""
    return {r["text"] for r in entry["rebs"] if not r["restr"] or keb in r["restr"]}


def parse_jlpt_csv(path):
    """Map JMdict seq -> JLPT level (5..1).

    `path` is a directory holding n1.csv..n5.csv, or a single file / list of files.
    The level is the digit in the filename (nN.csv). A seq in several levels keeps
    the easiest one (highest number). Rows with an empty seq are skipped.
    """
    if isinstance(path, (str, Path)):
        p = Path(path)
        files = sorted(p.glob("n[1-5].csv")) if p.is_dir() else [p]
    else:
        files = [Path(x) for x in path]
    levels = {}
    for fp in files:
        level = int(re.search(r"n(\d)\.csv$", fp.name).group(1))
        with open(fp, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                if not row["jmdict_seq"]:  # real files have a few seq-less rows (bare kanji)
                    continue
                seq = int(row["jmdict_seq"])
                levels[seq] = max(levels.get(seq, 0), level)
    return levels
