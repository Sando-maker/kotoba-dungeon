# Zone battle backdrops

`web/img/bg/zone0.png` … `zone7.png` (288×80, shown pixelated behind the battle arena) were drawn with
[pixelcore](https://github.com/xikhar/pixelcore) (MIT), from the briefs that `make_briefs.py` writes.

Themes: 0 mossy cave mouth · 1 glowing mushroom grotto · 2 goblin mine · 3 overgrown ruin at night ·
4 crypt · 5 crystal cavern · 6 lava cave · 7 demon king's throne hall. The middle of each frame stays calm:
the combo counter sits there.

To redraw one (pixelcore checked out somewhere, `$S` = its `skills/pixelcore` folder):

    py make_briefs.py                                   # brief0.json … brief7.json next to this file
    node $S/scripts/new-project.mjs bg --kind still --size 288x80
    # in bg/main.js: paint the surfaces (forms on), lamps a little stronger (intensity 2.2)
    node $S/scripts/refkit.mjs plan --brief brief5.json --out bg/plan.json
    cd bg && PX_GPU=swiftshader node $S/scripts/shot.mjs index.html --out zone5.png --t 0 --scale 1

`PX_GPU=swiftshader` (software WebGL) was needed on the machine these were made on: the hardware path failed to
link the composite shader. Set `CHROME` to an Edge or Chrome executable if the script cannot find one.
