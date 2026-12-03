// One shared palette for every sprite (top-left light, warm torchlight accents): the original 16 colours
// (indices 0–f, unchanged) + 16 added for the 48×48 characters (skin, hair and cloth ramps). Max 32.
// Grids are strings: '.' = transparent, any other char = index into PALETTE via PALETTE_KEYS.
export const PALETTE_KEYS = '0123456789abcdefghijklmnopqrstuv';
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
  '#f9dcc4', // g skin light
  '#eeb594', // h skin shade
  '#f2899b', // i blush / pink highlight
  '#1c2650', // j navy dark
  '#5b8fe0', // k light blue
  '#4b2a7a', // l dark violet
  '#8a55c9', // m violet
  '#c9a2f0', // n lilac
  '#123a40', // o dark teal
  '#23817a', // p teal
  '#5cc9b4', // q light teal
  '#ffffff', // r white (eye shine, glints)
  '#dfe4ee', // s steel light
  '#97a1b8', // t steel
  '#4d566e', // u steel dark
  '#b4ef80', // v light green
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
