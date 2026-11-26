// One shared 16-colour palette for every sprite (top-left light, warm torchlight accents).
// Grids are strings: '.' = transparent, any other char = index into PALETTE via PALETTE_KEYS.
export const PALETTE_KEYS = '0123456789abcdef';
export const PALETTE = [
  '#140c1c', // 0 outline
  '#2b2238', // 1 deep purple (shadow, dark cloth)
  '#544463', // 2 purple grey (stone / metal shadow)
  '#8f7fa3', // 3 lavender grey (metal, bone shade)
  '#efe6d6', // 4 bone white (highlight)
  '#4a2b26', // 5 dark brown
  '#8b5236', // 6 brown (leather, wood)
  '#d99a66', // 7 tan (skin)
  '#f07c2e', // 8 ember orange
  '#ffd56b', // 9 gold
  '#8e2433', // a dark red
  '#e0475a', // b red
  '#2b6a3c', // c dark green
  '#62c45a', // d green
  '#2f5aa8', // e blue
  '#7fd6ff', // f cyan glow
];

// ---- frame helpers (used by the sprite data modules) ----

// Breathing: rows 0..split-1 move down 1px and row `split` is absorbed (feet stay planted).
export function breathe(rows, split) {
  const blank = '.'.repeat(rows[0].length);
  return rows.map((r, y) => (y === 0 ? blank : y <= split ? rows[y - 1] : r));
}

// Whole-sprite vertical shift (dy > 0 = down); rows that fall off are dropped.
export function shift(rows, dy) {
  const blank = '.'.repeat(rows[0].length);
  return rows.map((_, y) => rows[y - dy] ?? blank);
}

// Set individual pixels: pixels is a list of [x, y, ch].
export function patch(rows, pixels) {
  const g = rows.map(r => r.split(''));
  for (const [x, y, ch] of pixels) g[y][x] = ch;
  return g.map(r => r.join(''));
}
