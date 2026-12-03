import { test, assert, assertEq } from './harness.js';
import { MONSTERS, BOSSES } from '../js/combat.js';
import { CHARACTERS } from '../js/characters.js';
import { PALETTE, PALETTE_KEYS } from '../js/sprites/palette.js';
import { SPRITES, spriteKeyForCharacter, spriteKeyForEnemy, spriteKeyForPower, spriteKeyForSymbol, spriteURL, spriteEl } from '../js/sprites/index.js';
import { POWERS, GREEK_POWER_IDS } from '../js/powers.js';
import { SYMBOLS } from '../js/slots.js';
import { render as renderGallery } from '../js/ui/sprites.js';

const enemyNames = (pools) => pools.flat().map(([name]) => name);

test('sprites: palette has at most 16 colours and one key per colour', () => {
  assert(PALETTE.length >= 2 && PALETTE.length <= 16, `palette size ${PALETTE.length}`);
  assertEq(PALETTE_KEYS.length, PALETTE.length);
  assert(!PALETTE_KEYS.includes('.'), "'.' is reserved for transparent");
  assertEq(new Set(PALETTE_KEYS).size, PALETTE_KEYS.length, 'keys unique');
});

test('sprites: 74 sprites (6 characters + 30 monsters + 11 bosses + 20 power spirits + 6 slot symbols + 1 item)', () => {
  // 8 characters; pirate / slime_hero use their emoji until they get art (characterEl).
  assertEq(Object.keys(CHARACTERS).length, 8);
  assertEq(Object.keys(CHARACTERS).filter(id => SPRITES[id]).length, 6);
  assertEq(Object.keys(SPRITES).length, 6 + enemyNames(MONSTERS).length + enemyNames(BOSSES).length + POWERS.length + SYMBOLS.length + 1);
  assertEq(Object.keys(SPRITES).length, 74);
});

test('sprites: every frame is exactly h rows of w palette chars', () => {
  for (const [key, s] of Object.entries(SPRITES)) {
    assert(Number.isInteger(s.w) && Number.isInteger(s.h), `${key} size`);
    for (const [fname, frames] of Object.entries(s.frames)) {
      frames.forEach((rows, i) => {
        assertEq(rows.length, s.h, `${key}.${fname}[${i}] rows`);
        rows.forEach((row, y) => {
          assertEq(row.length, s.w, `${key}.${fname}[${i}] row ${y} length`);
          for (const ch of row) assert(ch === '.' || PALETTE_KEYS.includes(ch), `${key}.${fname}[${i}] row ${y} bad char ${ch}`);
        });
      });
    }
  }
});

test('sprites: the two idle frames differ (visible bob/blink)', () => {
  for (const [key, s] of Object.entries(SPRITES)) {
    assert(s.frames.idle[0].join('') !== s.frames.idle[1].join(''), `${key} idle frames identical`);
  }
});

test('sprites: characters have idle x2 + attack x1', () => {
  for (const id of Object.keys(CHARACTERS)) {
    const s = SPRITES[spriteKeyForCharacter(id)];
    assert(s, `sprite for ${id}`);
    assertEq(s.frames.idle.length, 2, `${id} idle`);
    assert(s.frames.attack && s.frames.attack.length === 1, `${id} attack`);
  }
});

test('sprites: every monster and boss name maps to a sprite with idle x2', () => {
  for (const name of [...enemyNames(MONSTERS), ...enemyNames(BOSSES)]) {
    const key = spriteKeyForEnemy(name);
    assert(key && SPRITES[key], `no sprite for ${name}`);
    assertEq(SPRITES[key].frames.idle.length, 2, `${name} idle`);
  }
  const keys = [...enemyNames(MONSTERS), ...enemyNames(BOSSES)].map(spriteKeyForEnemy);
  assertEq(new Set(keys).size, keys.length, 'each enemy has its own sprite');
});

test('sprites: unknown enemy name -> null (emoji fallback)', () => {
  assertEq(spriteKeyForEnemy('없는 몬스터'), null);
  assertEq(spriteKeyForEnemy(undefined), null);
});

test('sprites: spriteURL returns a memoised PNG data URL', () => {
  const a = spriteURL('adventurer');
  assert(typeof a === 'string' && a.startsWith('data:image/png'), 'png data url');
  assert(spriteURL('adventurer') === a, 'memoised');
  assert(spriteURL('adventurer', 'attack', 0) !== a, 'attack differs from idle');
});

test('sprites: spriteEl is pixelated and integer-scaled', () => {
  const el = spriteEl('slime', { scale: 3, className: 'x' });
  assertEq(el.style.width, '96px');
  assert(el.classList.contains('sprite') && el.classList.contains('x'), 'classes');
  const imgs = el.querySelectorAll('img');
  assert(imgs.length >= 2, 'two idle frames');
  for (const img of imgs) assert(img.src.startsWith('data:image/png'), 'img src');
  const hero = spriteEl('adventurer', { scale: 2 });
  assert(hero.querySelector('img.sprite-attack'), 'character carries attack frame');
});

// Sprites added with the merchant/powers update: strict geometry, palette and outline rules.
const NEW_CHARS = ['mage', 'rogue', 'archer'];
const NEW_MONSTERS = ['달팽이', '두더지', '나무 정령', '미믹 상자', '해골 기사', '하피',
  '반딧불 도깨비불', '이끼 거북', '젤리 문어', '가시 고슴도치', '늑대인간', '오크 전사', '사티로스', '가고일',
  '리치', '키메라', '그림자 암살자', '수정 골렘'];
const NEW_BOSSES = ['거대 달팽이 여왕', '용암 마인', '미노타우로스', '사이클롭스', '머리 셋 히드라'];
const newKeys = () => [...NEW_CHARS.map(spriteKeyForCharacter), ...[...NEW_MONSTERS, ...NEW_BOSSES].map(spriteKeyForEnemy),
  ...POWERS.map(p => spriteKeyForPower(p.id)), ...SYMBOLS.map(spriteKeyForSymbol), 'item_awaken_stone'];

test('sprites: new characters have their own 32x32 sprite (idle x2 + attack)', () => {
  for (const id of NEW_CHARS) {
    assertEq(spriteKeyForCharacter(id), id);
    const s = SPRITES[id];
    assertEq([s.w, s.h], [32, 32], id);
    assertEq(s.frames.idle.length, 2); assertEq(s.frames.attack.length, 1);
    assert(s.frames.attack[0].join('') !== s.frames.idle[0].join(''), `${id} attack differs`);
  }
});
test('sprites: new monsters resolve by name (32x32), new bosses 48x48', () => {
  for (const n of NEW_MONSTERS) { const k = spriteKeyForEnemy(n); assert(k && SPRITES[k], n); assertEq([SPRITES[k].w, SPRITES[k].h], [32, 32], n); }
  for (const n of NEW_BOSSES) { const k = spriteKeyForEnemy(n); assert(k && SPRITES[k], n); assertEq([SPRITES[k].w, SPRITES[k].h], [48, 48], n); }
});
test('sprites: every power has a 32x32 spirit power_<id> with idle x2', () => {
  for (const p of POWERS) {
    const k = spriteKeyForPower(p.id);
    assertEq(k, `power_${p.id}`);
    const s = SPRITES[k];
    assert(s, k); assertEq([s.w, s.h], [32, 32], k); assertEq(s.frames.idle.length, 2, k);
  }
  assertEq(spriteKeyForPower('nope'), null);
  for (const id of GREEK_POWER_IDS) assertEq(spriteKeyForPower(id), `power_${id}`, id);
});
test('sprites: awakening stone icon item_awaken_stone is 16x16 or 24x24 with idle x2', () => {
  const s = SPRITES.item_awaken_stone;
  assert(s && s.w === s.h && (s.w === 16 || s.w === 24), 'item_awaken_stone size');
  assertEq(s.frames.idle.length, 2);
});
test('sprites: every slot symbol has slot_<symbol> at 16x16 or 24x24', () => {
  for (const sym of SYMBOLS) {
    const k = spriteKeyForSymbol(sym);
    assertEq(k, `slot_${sym}`);
    const s = SPRITES[k];
    assert(s && s.w === s.h && (s.w === 16 || s.w === 24), k);
  }
  assertEq(spriteKeyForSymbol('nope'), null);
});
test('sprites: new sprites have a closed 1px dark outline, a transparent border and real colour', () => {
  for (const key of newKeys()) {
    const s = SPRITES[key];
    for (const [fname, frames] of Object.entries(s.frames)) {
      frames.forEach((rows, i) => {
        const at = (x, y) => (y < 0 || y >= s.h || x < 0 || x >= s.w ? '.' : rows[y][x]);
        const used = new Set();
        for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
          const c = rows[y][x];
          if (c === '.') continue;
          used.add(c);
          if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
            throw new Error(`${key}.${fname}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
          }
          if (x === 0 || y === 0 || x === s.w - 1 || y === s.h - 1) throw new Error(`${key}.${fname}[${i}] touches the edge at (${x},${y})`);
        }
        assert(used.size >= 4, `${key} uses only ${used.size} colours`);
      });
    }
  }
});
test('sprites: new sprite frames are all distinct designs (no copy of another sprite)', () => {
  const seen = new Map();
  for (const [key, s] of Object.entries(SPRITES)) {
    const f = s.frames.idle[0].join('|');
    assert(!seen.has(f), `${key} duplicates ${seen.get(f)}`);
    seen.set(f, key);
  }
});
test('gallery (?debug=sprites) shows every sprite key in its sections', () => {
  const root = document.createElement('div');
  renderGallery(root, {}, { go() {} });
  const shown = new Set([...root.querySelectorAll('[data-sprite]')].map(el => el.dataset.sprite));
  for (const key of Object.keys(SPRITES)) assert(shown.has(key), `gallery misses ${key}`);
  const titles = [...root.querySelectorAll('h3')].map(e => e.textContent).join('|');
  for (const t of ['캐릭터', '몬스터', '보스', '정령(권능)', '슬롯 그림', '아이템']) assert(titles.includes(t), `section ${t}`);
});
