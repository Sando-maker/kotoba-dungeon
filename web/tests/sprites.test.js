import { test, assert, assertEq } from './harness.js';
import { MONSTERS, BOSSES } from '../js/combat.js';
import { CHARACTERS } from '../js/characters.js';
import { PALETTE, PALETTE_KEYS } from '../js/sprites/palette.js';
import { SPRITES, spriteKeyForCharacter, spriteKeyForEnemy, spriteURL, spriteEl } from '../js/sprites/index.js';

const enemyNames = (pools) => pools.flat().map(([name]) => name);

test('sprites: palette has at most 16 colours and one key per colour', () => {
  assert(PALETTE.length >= 2 && PALETTE.length <= 16, `palette size ${PALETTE.length}`);
  assertEq(PALETTE_KEYS.length, PALETTE.length);
  assert(!PALETTE_KEYS.includes('.'), "'.' is reserved for transparent");
  assertEq(new Set(PALETTE_KEYS).size, PALETTE_KEYS.length, 'keys unique');
});

test('sprites: 21 sprites (3 characters + 12 monsters + 6 bosses)', () => {
  assertEq(Object.keys(SPRITES).length, 3 + enemyNames(MONSTERS).length + enemyNames(BOSSES).length);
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
