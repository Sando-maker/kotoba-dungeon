"""Convert an AI-generated 3-frame sprite sheet (magenta background) into the game's 48x48 palette grids.

Input: a wide image with ONE character in 3 poses side by side (idle, idle 2, attack) on flat #FF00FF, drawn as
large pseudo-pixels (the model never keeps a strict grid). Output: three 48x48 grids of palette keys ('.' =
transparent), a 4x preview PNG, and a JSON with the grids.

Steps: mask the magenta, drop the generator's watermark corner, split the sheet into 3 frames at the two widest
empty column gaps, pick ONE scale per sheet from the idle frames' height, anchor every frame on its floor shadow
(bottom centre), then downsample by majority vote of palette-quantised source pixels (no blending, so no new
colours), and finally clean up: lone pixels, a closed 1 px outline.

    py tools/art/nb_convert.py SRC.png OUT_DIR [--height 44] [--name warrior_f]

The king slime loses its mouth at the default sampling; convert it with --size 96 --frames 2 --row-phase 0.8,0.4
"""
import argparse, json, os, re
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PALETTE_JS = os.path.join(HERE, '..', '..', 'web', 'js', 'sprites', 'palette.js')
KEYS = '0123456789abcdefghijklmnopqrstuv'
SIZE = 48


def load_palette():
    src = open(PALETTE_JS, encoding='utf8').read()
    block = src[src.index('export const PALETTE = ['):]
    block = block[:block.index('];')]
    cols = re.findall(r"'#([0-9a-fA-F]{6})'", block)
    assert len(cols) == 32, len(cols)
    return np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in cols], dtype=np.float64)


def to_lab(rgb):
    """sRGB 0..255 (…,3) -> CIELAB (…,3)."""
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def foreground(img):
    a = img.astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    magenta = (r > 170) & (b > 170) & (g < 110) & (np.abs(r - b) < 90)
    fg = ~magenta
    if img.shape[2] == 4:
        fg &= img[..., 3] > 128
    h, w = fg.shape
    x0, y0, x1, y1 = sparkle_box(w, h)                  # never read the generator's sparkle as a part of the drawing;
    fg[y0:y1, x0:x1] = False                            # patch_sparkle() fills what it covered (native path)
    return fg


def sparkle_box(w, h):
    """The generator stamps a 48x48 px sparkle, 96 px off the right and bottom edges, on every sheet."""
    return w - 146, h - 146, w - 94, h - 94


def split_frames(fg, n=3):
    cols = fg.sum(0) > 0
    xs = np.flatnonzero(cols)
    x0, x1 = xs[0], xs[-1] + 1
    gaps, run = [], None                                # empty column runs inside [x0, x1)
    for x in range(x0, x1):
        if not cols[x]:
            run = run if run is not None else x
        elif run is not None:
            gaps.append((x - run, run, x)); run = None
    big = [g for g in gaps if g[0] >= 12]
    if len(big) < n - 1:                                # poses touch (a long blade): cut at the emptiest column
        counts = fg.sum(0)                              # near each 1/n of the sheet instead
        big = []
        for k in range(1, n):
            c = x0 + (x1 - x0) * k // n
            lo, hi = c - (x1 - x0) // 10, c + (x1 - x0) // 10
            x = lo + int(np.argmin(counts[lo:hi]))
            big.append((0, x, x + 1))
    cuts = sorted(sorted(big, reverse=True)[:n - 1], key=lambda g: g[1])
    bounds, start = [], x0
    for _, a, b in cuts:
        bounds.append((start, a)); start = b
    bounds.append((start, x1))
    return bounds


def frame_box(fg, xa, xb):
    sub = fg[:, xa:xb]
    ys = np.flatnonzero(sub.sum(1) > 0)
    return ys[0], ys[-1] + 1


def anchor_x(fg, xa, xb, yb):
    """x centre of the floor shadow: the bottom 4 % of the frame's rows."""
    sub = fg[:, xa:xb]
    band = sub[max(0, yb - max(4, int(sub.shape[0] * 0.04))):yb]
    xs = np.flatnonzero(band.sum(0) > 0)
    return xa + (xs[0] + xs[-1] + 1) / 2 if len(xs) else (xa + xb) / 2


def convert(path, height=44):
    img = np.array(Image.open(path).convert('RGBA'))
    fg = foreground(img)
    pal = load_palette()
    pal_lab = to_lab(pal)
    lab = to_lab(img[..., :3].astype(np.float64))
    d = ((lab[..., None, :] - pal_lab[None, None, :, :]) ** 2).sum(-1)
    idx = d.argmin(-1)                                  # nearest palette index per source pixel
    bounds = split_frames(fg)
    boxes = [frame_box(fg, a, b) for a, b in bounds]
    idle_h = max(b - a for a, b in boxes[:2])
    s = idle_h / height                                 # source px per game px (one scale for the sheet)
    frames = []
    for (xa, xb), (ya, yb) in zip(bounds, boxes):
        ax = anchor_x(fg, xa, xb, yb)
        grid = np.full((SIZE, SIZE), -1, dtype=np.int32)
        for gy in range(SIZE):
            sy0 = yb - (SIZE - gy) * s                  # bottom row of the grid = bottom of the shadow
            for gx in range(SIZE):
                sx0 = ax + (gx - SIZE / 2) * s
                y0, y1 = int(round(sy0)), int(round(sy0 + s))
                x0, x1 = int(round(sx0)), int(round(sx0 + s))
                if y1 <= 0 or x1 <= xa or y0 >= img.shape[0] or x0 >= xb:
                    continue
                y0, x0, y1, x1 = max(y0, 0), max(x0, xa), min(y1, img.shape[0]), min(x1, xb)
                m = fg[y0:y1, x0:x1]
                if m.size == 0 or m.mean() < 0.45:
                    continue
                vals = idx[y0:y1, x0:x1][m]
                grid[gy, gx] = np.bincount(vals, minlength=32).argmax()
        frames.append(cleanup(grid, pal))
    return frames


def cleanup(g, pal):
    h, w = g.shape
    out = g.copy()
    # lone pixels: an opaque pixel with no 4-neighbour of its own colour takes the commonest neighbour colour
    for y in range(h):
        for x in range(w):
            c = g[y, x]
            if c < 0:
                continue
            nb = [g[yy, xx] for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)) if 0 <= yy < h and 0 <= xx < w]
            if c not in nb:
                op = [n for n in nb if n >= 0]
                if len(op) >= 3:
                    out[y, x] = max(set(op), key=op.count)
    g = out
    # a transparent 1 px border (a cropped blade or arc stops short of the cell edge)
    g = g.copy(); g[0, :] = g[-1, :] = -1; g[:, 0] = g[:, -1] = -1
    # closed outline: every opaque pixel that touches transparency becomes the outline colour 0
    lum = np.full(len(pal), 999.0)
    out = g.copy()
    for y in range(h):
        for x in range(w):
            if g[y, x] < 0:
                continue
            edge = any(not (0 <= yy < h and 0 <= xx < w) or g[yy, xx] < 0 for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)))
            if edge and lum[g[y, x]] > 70:
                out[y, x] = 0
    return out


# ---------------------------------------------------------------- native-grid path (higher quality)
# The generator draws on a small pixel canvas and upscales it by a non-integer factor (1344x756 = 256x144 x 5.25).
# Sampling the centre of every source cell recovers the original pixels exactly; resizing the big image instead
# mixes neighbouring cells and smears eyes and outlines.

def grid_phase(fg_rgb, pitch):
    """best phase (x, y) for a known pitch: colour edges should fall on cell borders."""
    out = []
    for axis in (1, 0):
        d = (np.abs(np.diff(fg_rgb, axis=axis)).sum(-1) > 40).sum(0 if axis == 1 else 1).astype(float)
        best = (-1e9, 0)
        for ph in np.arange(0, pitch, 0.05):
            pos = (np.arange(len(d)) + 0.5 - ph) % pitch
            on = (pos < 0.6) | (pos > pitch - 0.6)
            sc = d[on].mean() - d[~on].mean()
            if sc > best[0]: best = (sc, ph)
        out.append(best[1])
    return out


def grid_score(rgb, pitch):
    """how well colour edges line up with cell borders for this pitch (best phase, x axis)."""
    d = (np.abs(np.diff(rgb, axis=1)).sum(-1) > 40).sum(0).astype(float)
    best = -1e9
    for ph in np.arange(0, pitch, 0.1):
        pos = (np.arange(len(d)) + 0.5 - ph) % pitch
        on = (pos < 0.6) | (pos > pitch - 0.6)
        best = max(best, d[on].mean() - d[~on].mean())
    return best


def detect_cols(img):
    """the generator's canvas width: 1344x756 sheets are 256 wide (pitch 5.25); other sizes vary."""
    rgb = img[..., :3].astype(np.int32)
    w = img.shape[1]
    cands = [c for c in range(192, 321) if 4.2 <= w / c <= 7.4]
    return max(cands, key=lambda c: grid_score(rgb, w / c))


def to_native(img, fg, cols=None):
    cols = cols or (256 if img.shape[1] == 1344 else detect_cols(img))
    pitch = img.shape[1] / cols
    rgb = img[..., :3].astype(np.int32)
    phx, phy = grid_phase(rgb, pitch)
    nx, ny = int((img.shape[1] - phx) // pitch), int((img.shape[0] - phy) // pitch)
    out = np.zeros((ny, nx, 3), dtype=np.float64)
    mask = np.zeros((ny, nx), dtype=bool)
    r = max(1, int(pitch * 0.22))
    for j in range(ny):
        cy = int(phy + (j + 0.5) * pitch)
        for i in range(nx):
            cx = int(phx + (i + 0.5) * pitch)
            m = fg[cy - r:cy + r + 1, cx - r:cx + r + 1]
            if m.mean() < 0.5:
                continue
            block = rgb[cy - r:cy + r + 1, cx - r:cx + r + 1][m]
            out[j, i] = np.median(block, axis=0)
            mask[j, i] = True
    return out, mask


def quantise(rgb, mask, pal_lab):
    lab = to_lab(rgb)
    idx = ((lab[..., None, :] - pal_lab[None, None]) ** 2).sum(-1).argmin(-1)
    return np.where(mask, idx, -1)


def patch_sparkle(g, hole):
    """Fill the cells the sparkle covered (hole) from the same body part in another pose of the sheet: slide a window
    over the drawing to the left and take the spot whose surroundings match best. On empty background nothing is drawn."""
    ys, xs = np.nonzero(hole)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    m = 5
    Y0, Y1, X0, X1 = max(0, y0 - m), min(g.shape[0], y1 + m), max(0, x0 - m), min(g.shape[1], x1 + m)
    win, ring = g[Y0:Y1, X0:X1], ~hole[Y0:Y1, X0:X1]
    if (win[ring] >= 0).mean() < 0.02:
        return g
    best = (9.0, 0, 0)
    for dy in range(-20, 21):
        if Y0 + dy < 0 or Y1 + dy > g.shape[0]:
            continue
        for dx in range(-X0, -(X1 - X0)):
            c = g[Y0 + dy:Y1 + dy, X0 + dx:X1 + dx]
            a, b = win[ring], c[ring]
            score = np.where((a < 0) != (b < 0), 1.0, np.where(a != b, 0.4, 0.0)).mean()
            if score < best[0]:
                best = (score, dy, dx)
    score, dy, dx = best
    out = g.copy()
    out[hole] = g[ys + dy, xs + dx]
    print(f'  sparkle patched from ({dx},{dy}), mismatch {score:.2f}')
    return out


NEAREST_FROM = 0.7
FLOOR_MARGIN = {48: 2, 64: 2, 96: 3}


def downscale_mode(g, f, size, ax, yb):
    yb = yb + FLOOR_MARGIN.get(size, 0) / f              # leave a few empty rows under the shadow
    """native palette grid -> size x size: mode of the native cells under each target cell (inner cells weigh 2x)."""
    out = np.full((size, size), -1, dtype=np.int32)
    s = 1 / f
    if f >= NEAREST_FROM:                               # a mild shrink: drop whole rows/columns, never mix pixels
        for gy in range(size):
            y = int(np.floor(yb - (size - gy - 0.5) * s))
            for gx in range(size):
                x = int(np.floor(ax + (gx + 0.5 - size / 2) * s))
                if 0 <= y < g.shape[0] and 0 <= x < g.shape[1]:
                    out[gy, gx] = g[y, x]
        return out
    for gy in range(size):
        y0 = yb - (size - gy) * s
        for gx in range(size):
            x0 = ax + (gx - size / 2) * s
            ys = range(int(np.floor(y0)), int(np.ceil(y0 + s)))
            xs = range(int(np.floor(x0)), int(np.ceil(x0 + s)))
            w = np.zeros(33)
            for y in ys:
                for x in xs:
                    if not (0 <= y < g.shape[0] and 0 <= x < g.shape[1]):
                        w[32] += 1; continue
                    ov = (min(y + 1, y0 + s) - max(y, y0)) * (min(x + 1, x0 + s) - max(x, x0))
                    if ov <= 0: continue
                    v = g[y, x]
                    w[32 if v < 0 else v] += ov
            if w[:32].sum() > w[32] * 0.8:
                c = int(w[:32].argmax())
                if w[0] >= 0.3 * w[:32].sum():   # keep thin outlines and eye pupils: the darkest tone wins at a third
                    c = 0
                out[gy, gx] = c
    return out


def convert_native(path, height=44, size=48, keep_native=False, nframes=3, row_phases=()):
    img = np.array(Image.open(path).convert('RGBA'))
    fg = foreground(img)
    pal = load_palette(); pal_lab = to_lab(pal)
    rgb, mask = to_native(img, fg)
    g = quantise(rgb, mask, pal_lab)
    hole_px = np.ones_like(fg); x0, y0, x1, y1 = sparkle_box(img.shape[1], img.shape[0]); hole_px[y0:y1, x0:x1] = False
    g = patch_sparkle(g, ~to_native(img, hole_px)[1])
    mask = g >= 0
    bounds = split_frames(mask, nframes)
    boxes = [frame_box(mask, a, b) for a, b in bounds]
    anchors = [anchor_x(mask, xa, xb, yb) for (xa, xb), (_, yb) in zip(bounds, boxes)]
    idle_h = max(b - a for a, b in boxes[:2])
    f = 1.0 if keep_native else min(1.0, height / idle_h)
    shift = 0.0
    if nframes == 2:                                    # monsters: both poses must fit the cell whole (wings, tails);
        left = max(ax - xa for (xa, _), ax in zip(bounds, anchors))      # one shift and one scale for the two, so
        right = max(xb - ax for (_, xb), ax in zip(bounds, anchors))     # the body does not jump between frames
        room = size / 2 - 1.5
        f = min(f, 2 * room / (left + right))
        half = room / f
        shift = half - left if left > half else max(0.0, right - half)
    frames = []
    for i, ((xa, xb), (ya, yb), ax) in enumerate(zip(bounds, boxes, anchors)):
        phase = row_phases[i] if i < len(row_phases) else 0.0
        sub = np.full_like(g, -1); sub[:, xa:xb] = g[:, xa:xb]
        frames.append(cleanup(downscale_mode(sub, f, size, ax + shift, yb + phase), pal))
    return frames, idle_h


def to_rows(g):
    return [''.join('.' if v < 0 else KEYS[v] for v in row) for row in g]


def preview(frames, pal, path, scale=4):
    strip = np.zeros((SIZE, SIZE * len(frames), 4), dtype=np.uint8)
    for i, g in enumerate(frames):
        for y in range(SIZE):
            for x in range(SIZE):
                if g[y, x] >= 0:
                    strip[y, i * SIZE + x, :3] = pal[g[y, x]]
                    strip[y, i * SIZE + x, 3] = 255
    Image.fromarray(strip).resize((strip.shape[1] * scale, SIZE * scale), Image.NEAREST).save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--height', type=int, default=44, help='idle frame height in game px (shadow included)')
    ap.add_argument('--name')
    ap.add_argument('--size', type=int, default=48, help='output cell size (96: keep the native pixels)')
    ap.add_argument('--old', action='store_true', help='the first, resize-based path')
    ap.add_argument('--frames', type=int, default=3, help='3 = idle, idle, attack (heroes); 2 = idle x2 (monsters)')
    ap.add_argument('--row-phase', default='', help='0..1 per frame, e.g. 0.8,0.4: which rows a shrink drops (when it eats a mouth)')
    a = ap.parse_args()
    name = a.name or os.path.splitext(os.path.basename(a.src))[0]
    os.makedirs(a.out, exist_ok=True)
    global SIZE
    SIZE = a.size
    if a.old:
        frames = convert(a.src, a.height)
    else:
        frames, nh = convert_native(a.src, a.height if a.size == 48 else a.size - 6, a.size, nframes=a.frames, row_phases=[float(v) for v in a.row_phase.split(',') if v])
        print(name, 'native idle height', nh)
    pal = load_palette()
    json.dump({'name': name, 'w': SIZE, 'h': SIZE, 'frames': {'idle': [to_rows(frames[0]), to_rows(frames[1])], **({'attack': [to_rows(frames[2])]} if len(frames) > 2 else {})}},
              open(os.path.join(a.out, f'{name}.json'), 'w', encoding='utf8'), indent=1)
    preview(frames, pal, os.path.join(a.out, f'{name}.png'))
    print(name, 'ok')


if __name__ == '__main__':
    main()
