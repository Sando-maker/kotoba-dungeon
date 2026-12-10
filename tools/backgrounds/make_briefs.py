# Generates one pixelcore brief per game zone (288x80 battle backdrops). Fractions of the frame.
import json, os
OUT = os.path.dirname(os.path.abspath(__file__))  # briefs are written next to this script

def S(id, plane, box, tone, form="flat", pattern="none", role="mass", **kw):
    d = {"id": id, "plane": plane, **({"box": box} if box else {}), "tone": tone, "form": form, "pattern": pattern, "role": role}
    d.update(kw); return d

def chip(a=0.02, c=0.05): return {"kind": "chip", "amp": a, "cell": c}
def wob(a=0.03, c=0.06): return {"kind": "wobble", "amp": a, "cell": c}
def floor(tone, pat="tiles", cell=0.18): return S("floor", "play", [0, 0.74, 1, 0.26], tone, {"kind": "plane", "pitch": 60, "yaw": 0, "horizon": 0.2}, {"kind": pat, "cell": cell}, cast="form")
def lamp(x, y, color, r=1.3, plane="far"): return {"x": x, "y": y, "radius": r, "color": color, "plane": plane}
def light_body(id, x, y, w, h, tone, emis=115, plane="far"): return S(id, plane, [x, y, w, h], tone, role="light", emis=emis)
def brief(shapes, lamps, key="#8fa0d0", ki=0.6, fill=(0.4, 0.36), haze="#2a2236"):
    return {"size": [288, 80], "scene": [1, 1], "planes": ["mid", "far"], "backdrop": True, "shapes": shapes,
            "light": {"key": {"azimuth": 100, "elevation": 60, "behind": False, "color": key, "intensity": ki},
                      "fill": {"near": fill[0], "far": fill[1]}, "haze": {"color": haze, "from": 0.5, "to": 0.6},
                      "lamps": lamps, "mirrors": []},
            "motion": [], "regions": [{"name": "floor", "box": [0, 0.75, 1, 0.25], "shape": "floor"}]}

Z = {}
# 0 가나: mossy cave mouth, daylight shaft from a crack, ferns
Z[0] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#4a5a52", "relief", {"kind": "clumps", "cell": 0.12}, edge=wob()),
    S("crack", "far", [0.4, 0, 0.2, 0.16], "#9cc0a8", role="opening", emis=45, edge=wob(0.04, 0.05)),
    S("rockL", "mid", [0, 0.05, 0.12, 0.75], "#5a6a5e", {"kind": "round", "of": "cylinder"}, {"kind": "clumps", "cell": 0.1}, edge=wob(0.04, 0.05)),
    S("rockR", "mid", [0.88, 0.1, 0.12, 0.7], "#5a6a5e", {"kind": "round", "of": "cylinder"}, {"kind": "clumps", "cell": 0.1}, edge=wob(0.04, 0.05)),
    S("mossL", "far", [0.08, 0.6, 0.3, 0.16], "#5f8f4c", "relief", "clumps", "accent", edge={"kind": "scallop", "amp": 0.04, "cell": 0.05}),
    S("mossR", "far", [0.64, 0.62, 0.28, 0.14], "#5f8f4c", "relief", "clumps", "accent", edge={"kind": "scallop", "amp": 0.04, "cell": 0.05}),
    floor("#4e5a48", "clumps", 0.12),
], [lamp(0.5, 0.05, "#e8f4d8", 2.0)], key="#cfe8d0", ki=0.9, fill=(0.45, 0.42), haze="#3a4a44")
# 1 N5: glowing mushroom grotto
Z[1] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#504a72", "relief", {"kind": "clumps", "cell": 0.14}, edge=wob()),
    S("stemL", "mid", [0.1, 0.32, 0.03, 0.44], "#d8cfc0", {"kind": "round", "of": "cylinder"}),
    S("capL", "mid", [0.03, 0.2, 0.17, 0.16], "#3fb8a8", {"kind": "round", "of": "dome"}, role="light", emis=95),
    S("stemR", "mid", [0.85, 0.4, 0.025, 0.36], "#d8cfc0", {"kind": "round", "of": "cylinder"}),
    S("capR", "mid", [0.79, 0.3, 0.14, 0.13], "#b860c8", {"kind": "round", "of": "dome"}, role="light", emis=95),
    S("shroomS", "far", [0.3, 0.64, 0.05, 0.08], "#3fb8a8", {"kind": "round", "of": "dome"}, role="light", emis=90),
    S("shroomS2", "far", [0.66, 0.66, 0.04, 0.07], "#b860c8", {"kind": "round", "of": "dome"}, role="light", emis=90),
    floor("#3a3a4e", "clumps", 0.12),
], [lamp(0.115, 0.3, "#5ee0d0", 1.3, "mid"), lamp(0.86, 0.38, "#d080e8", 1.2, "mid")], key="#7080c0", ki=0.5, fill=(0.4, 0.36), haze="#2a2640")
# 2 N4: goblin mine: timber frames, lanterns, rails
Z[2] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#5a4a40", "relief", {"kind": "clumps", "cell": 0.12}, edge=wob()),
    S("postL", "mid", [0.16, 0.08, 0.035, 0.7], "#6e4a2c", "flat", {"kind": "boards", "cell": 0.08}),
    S("postR", "mid", [0.8, 0.08, 0.035, 0.7], "#6e4a2c", "flat", {"kind": "boards", "cell": 0.08}),
    S("beam", "mid", [0.1, 0.06, 0.8, 0.07], "#7a5434", "flat", {"kind": "boards", "cell": 0.1}),
    light_body("lanL", 0.24, 0.2, 0.022, 0.09, "#ffc060"), light_body("lanR", 0.755, 0.2, 0.022, 0.09, "#ffc060"),
    S("ore", "far", [0.42, 0.3, 0.16, 0.2], "#8a6a3a", "relief", "marks", "accent", edge=chip(0.03, 0.04)),
    floor("#4a3a30", "boards", 0.16),
], [lamp(0.251, 0.24, "#ffa040"), lamp(0.766, 0.24, "#ffa040")], key="#a08070", ki=0.35, fill=(0.38, 0.34), haze="#2e221c")
# 3 N3: overgrown forest ruin at night, moon window, roots
Z[3] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#4a4a5a", "relief", {"kind": "courses", "cell": 0.13}, edge=chip()),
    S("window", "far", None, "#3c5688", role="opening", emis=35, outline=[[0.45,0.46],[0.45,0.2],[0.47,0.12],[0.5,0.09],[0.53,0.12],[0.55,0.2],[0.55,0.46]]),
    S("rootL", "mid", [0, 0, 0.14, 0.8], "#4a3a2c", {"kind": "round", "of": "cylinder"}, {"kind": "streaks", "cell": 0.06}, edge=wob(0.05, 0.06)),
    S("rootR", "mid", [0.87, 0, 0.13, 0.8], "#4a3a2c", {"kind": "round", "of": "cylinder"}, {"kind": "streaks", "cell": 0.06}, edge=wob(0.05, 0.06)),
    S("vines", "far", [0.1, 0, 0.8, 0.14], "#3e6a40", "relief", "clumps", "accent", edge={"kind": "scallop", "amp": 0.05, "cell": 0.05}),
    floor("#3e4a3e", "clumps", 0.12),
], [lamp(0.5, 0.25, "#a0c0ff", 1.8)], key="#90a8e0", ki=0.5, fill=(0.38, 0.34), haze="#22283a")
# 4 N2: crypt: niches, candles, cold
Z[4] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#4e4a5e", "relief", {"kind": "courses", "cell": 0.12}, edge=chip()),
    S("nicheL", "far", [0.12, 0.2, 0.12, 0.3], "#16121e", role="opening"),
    S("nicheM", "far", [0.44, 0.16, 0.12, 0.34], "#16121e", role="opening"),
    S("nicheR", "far", [0.76, 0.2, 0.12, 0.3], "#16121e", role="opening"),
    light_body("candL", 0.175, 0.42, 0.012, 0.06, "#ffe0a0", 110), light_body("candR", 0.815, 0.42, 0.012, 0.06, "#ffe0a0", 110),
    S("pillarL", "mid", [0, 0, 0.06, 0.8], "#5e5a70", {"kind": "round", "of": "cylinder"}, {"kind": "courses", "cell": 0.2}, edge=chip()),
    S("pillarR", "mid", [0.94, 0, 0.06, 0.8], "#5e5a70", {"kind": "round", "of": "cylinder"}, {"kind": "courses", "cell": 0.2}, edge=chip()),
    floor("#3a3848", "tiles", 0.2),
], [lamp(0.18, 0.43, "#ffd080", 1.0), lamp(0.82, 0.43, "#ffd080", 1.0), lamp(0.5, 0.3, "#7080d0", 1.0)], key="#8090c8", ki=0.55, fill=(0.4, 0.36), haze="#24223a")
# 5 N1: crystal cavern
Z[5] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#46406a", "relief", {"kind": "clumps", "cell": 0.14}, edge=wob()),
    S("crysL", "mid", None, "#6ac8f0", "relief", role="light", emis=75, outline=[[0.0,0.76],[0.02,0.42],[0.05,0.3],[0.07,0.5],[0.09,0.22],[0.12,0.46],[0.14,0.36],[0.16,0.76]]),
    S("crysR", "mid", None, "#c07af0", "relief", role="light", emis=75, outline=[[0.84,0.76],[0.86,0.38],[0.885,0.52],[0.91,0.26],[0.935,0.48],[0.955,0.34],[0.98,0.76]]),
    S("stal", "far", [0.2, 0, 0.6, 0.12], "#3a3458", "relief", "streaks", edge={"kind": "step", "amp": 0.06, "cell": 0.04}),
    floor("#2e2c44", "clumps", 0.14),
], [lamp(0.09, 0.45, "#60c8ff", 1.4, "mid"), lamp(0.9, 0.5, "#c080ff", 1.4, "mid")], key="#7070c0", ki=0.45, fill=(0.4, 0.36), haze="#24223e")
# 6 준1급: lava cave
Z[6] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#4a2e2a", "relief", {"kind": "clumps", "cell": 0.12}, edge=wob()),
    S("lavafallL", "far", [0.32, 0, 0.055, 0.72], "#ff7a20", role="light", emis=115, edge=wob(0.03, 0.04)),
    S("lavafallR", "far", [0.625, 0, 0.055, 0.72], "#ff7a20", role="light", emis=115, edge=wob(0.03, 0.04)),
    S("rockL", "mid", [0, 0.1, 0.12, 0.7], "#3e2622", {"kind": "round", "of": "cylinder"}, {"kind": "clumps", "cell": 0.1}, edge=wob(0.04, 0.05)),
    S("rockR", "mid", [0.88, 0.06, 0.12, 0.74], "#3e2622", {"kind": "round", "of": "cylinder"}, {"kind": "clumps", "cell": 0.1}, edge=wob(0.04, 0.05)),
    S("veinL", "far", [0.1, 0.4, 0.18, 0.03], "#ff5a10", role="light", emis=100, edge=wob(0.02, 0.03)),
    S("veinR", "far", [0.72, 0.3, 0.16, 0.03], "#ff5a10", role="light", emis=100, edge=wob(0.02, 0.03)),
    floor("#3a2420", "cells", 0.14),
], [lamp(0.35, 0.5, "#ff6a20", 1.6), lamp(0.65, 0.5, "#ff6a20", 1.6)], key="#c06040", ki=0.3, fill=(0.36, 0.3), haze="#2e1612")
# 7 1급: demon king's throne hall
Z[7] = brief([
    S("wall", "far", [0, 0, 1, 0.76], "#54405a", "relief", {"kind": "courses", "cell": 0.11}, edge=chip()),
    S("bannerL", "far", [0.28, 0.06, 0.07, 0.42], "#b02040", "flat", {"kind": "weave", "cell": 0.04}, edge={"kind": "step", "amp": 0.02, "cell": 0.03}),
    S("bannerR", "far", [0.65, 0.06, 0.07, 0.42], "#b02040", "flat", {"kind": "weave", "cell": 0.04}, edge={"kind": "step", "amp": 0.02, "cell": 0.03}),
    S("throne", "far", [0.44, 0.2, 0.12, 0.54], "#4a3050", "relief", "panels"),
    light_body("brazL", 0.12, 0.34, 0.03, 0.1, "#c060ff", 120), light_body("brazR", 0.85, 0.34, 0.03, 0.1, "#c060ff", 120),
    S("pillarL", "mid", [0, 0, 0.06, 0.8], "#4a3a50", {"kind": "round", "of": "cylinder"}, {"kind": "courses", "cell": 0.2}, edge=chip()),
    S("pillarR", "mid", [0.94, 0, 0.06, 0.8], "#4a3a50", {"kind": "round", "of": "cylinder"}, {"kind": "courses", "cell": 0.2}, edge=chip()),
    floor("#30222e", "tiles", 0.2),
], [lamp(0.135, 0.38, "#b050ff", 1.4), lamp(0.865, 0.38, "#b050ff", 1.4), lamp(0.5, 0.2, "#ff3050", 1.0)], key="#a06080", ki=0.5, fill=(0.4, 0.36), haze="#2a1a2e")

for z, b in Z.items():
    json.dump(b, open(os.path.join(OUT, f"brief{z}.json"), "w", encoding="utf8"), indent=1, ensure_ascii=False)
print("wrote", len(Z))
