import { test, assert, assertEq } from './harness.js';
import { MONSTERS, BOSSES } from '../js/combat.js';
import { CHARACTERS } from '../js/characters.js';
import { PALETTE, PALETTE_KEYS } from '../js/sprites/palette.js';
import { CHARACTER_SPRITES } from '../js/sprites/characters.js';
import { MALE_HERO_SPRITES } from '../js/sprites/heroes_m.js';
import { EVOLUTION_SPRITES } from '../js/sprites/evolutions.js';
import { HD_HERO_SPRITES } from '../js/sprites/heroes_hd.js';
import { HD_MONSTER_SPRITES } from '../js/sprites/monsters_hd.js';
import { HD_BOSS_SPRITES } from '../js/sprites/bosses_hd.js';
import { HUMAN_CLASSES } from '../js/characters.js';
import { SPRITES, BASE_SPRITES, spriteKeyForCharacter, spriteKeyForEnemy, spriteKeyForPower, spriteKeyForSymbol, spriteURL, spriteEl } from '../js/sprites/index.js';
import { POWERS, GREEK_POWER_IDS } from '../js/powers.js';
import { SYMBOLS } from '../js/slots.js';
import { render as renderGallery } from '../js/ui/sprites.js';

const enemyNames = (pools) => pools.flat().map(([name]) => name);

test('sprites: palette has at most 32 colours and one key per colour', () => {
  assert(PALETTE.length >= 2 && PALETTE.length <= 32, `palette size ${PALETTE.length}`);
  for (const c of PALETTE) assert(/^#[0-9a-f]{6}$/.test(c), c);
  assertEq(new Set(PALETTE).size, PALETTE.length, 'colours unique');
  assertEq(PALETTE_KEYS.length, PALETTE.length);
  assert(!PALETTE_KEYS.includes('.'), "'.' is reserved for transparent");
  assertEq(new Set(PALETTE_KEYS).size, PALETTE_KEYS.length, 'keys unique');
});

test('sprites: 87 sprites (8 characters + 5 male heroes + 6 evolutions + 30 monsters + 11 bosses + 20 power spirits + 6 slot symbols + 1 item)', () => {
  assertEq(Object.keys(CHARACTERS).length, 8);
  assertEq(Object.keys(CHARACTERS).filter(id => SPRITES[id]).length, 8);
  assertEq(Object.keys(SPRITES).length, 8 + 5 + 6 + enemyNames(MONSTERS).length + enemyNames(BOSSES).length + POWERS.length + SYMBOLS.length + 1);
  assertEq(Object.keys(SPRITES).length, 87);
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
const NEW_CHARS = Object.keys(CHARACTERS); // all 8, redrawn at 48x48
const NEW_MONSTERS = ['달팽이', '두더지', '나무 정령', '미믹 상자', '해골 기사', '하피',
  '반딧불 도깨비불', '이끼 거북', '젤리 문어', '가시 고슴도치', '늑대인간', '오크 전사', '사티로스', '가고일',
  '리치', '키메라', '그림자 암살자', '수정 골렘'];
const NEW_BOSSES = ['거대 달팽이 여왕', '용암 마인', '미노타우로스', '사이클롭스', '머리 셋 히드라'];
const newKeys = () => [...NEW_CHARS.map(spriteKeyForCharacter), ...[...NEW_MONSTERS, ...NEW_BOSSES].map(spriteKeyForEnemy),
  ...POWERS.map(p => spriteKeyForPower(p.id)), ...SYMBOLS.map(spriteKeyForSymbol), 'item_awaken_stone'];

test('sprites: every character has its own 48x48 sprite (idle x2 + attack), frames all different', () => {
  assertEq(Object.keys(CHARACTER_SPRITES), Object.keys(CHARACTERS), 'same ids, same order');
  for (const id of NEW_CHARS) {
    assertEq(spriteKeyForCharacter(id), id);
    const s = CHARACTER_SPRITES[id];
    assert(SPRITES[id] === s || SPRITES[id] === HD_HERO_SPRITES[id], `${id} registered`);
    assertEq([s.w, s.h], [48, 48], id);
    assertEq(s.frames.idle.length, 2); assertEq(s.frames.attack.length, 1);
    const [a, b] = s.frames.idle.map(f => f.join(''));
    const atk = s.frames.attack[0].join('');
    assert(a !== b, `${id} idle frames differ`);
    assert(atk !== a && atk !== b, `${id} attack differs`);
  }
});
test('sprites: 48x48 characters use the extended palette (skin/hair ramps) and fill the canvas like chibi figures', () => {
  for (const id of NEW_CHARS) {
    const rows = CHARACTER_SPRITES[id].frames.idle[0];
    const used = new Set(rows.join('').replace(/\./g, ''));
    assert(used.size >= 8, `${id} uses only ${used.size} colours`);
    assert([...used].some(c => PALETTE_KEYS.indexOf(c) >= 16), `${id} uses an added colour`);
    const filled = rows.map(r => /[^.]/.test(r));
    const top = filled.indexOf(true), bottom = filled.lastIndexOf(true);
    assert(bottom >= 44 && bottom <= 46, `${id} stands on the floor (row ${bottom})`);
    assert(bottom - top >= 28, `${id} is tall enough (${bottom - top + 1} rows)`);
  }
});
test('sprites: palette extension keeps the original 16 colours at their indices (old sprites unchanged)', () => {
  assertEq(PALETTE.slice(0, 16), ['#140c1c', '#2b2238', '#544463', '#8f7fa3', '#efe6d6', '#4a2b26', '#8b5236', '#d99a66',
    '#f07c2e', '#ffd56b', '#8e2433', '#e0475a', '#2b6a3c', '#62c45a', '#2f5aa8', '#7fd6ff']);
  assertEq(PALETTE_KEYS.slice(0, 16), '0123456789abcdef');
});
test('sprites: new monsters resolve by name (32x32), new bosses 48x48', () => {
  for (const n of NEW_MONSTERS) { const k = spriteKeyForEnemy(n); assert(k && BASE_SPRITES[k], n); assertEq([BASE_SPRITES[k].w, BASE_SPRITES[k].h], [32, 32], n); }
  for (const n of NEW_BOSSES) { const k = spriteKeyForEnemy(n); assert(k && BASE_SPRITES[k], n); assertEq([BASE_SPRITES[k].w, BASE_SPRITES[k].h], [48, 48], n); }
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
    const s = BASE_SPRITES[key];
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
test('sprites: all 30 normal monsters are 32x32 with a closed outline, transparent border and extended-palette shading', () => {
  const names = enemyNames(MONSTERS);
  assertEq(names.length, 30);
  for (const name of names) {
    const key = spriteKeyForEnemy(name);
    const s = BASE_SPRITES[key];
    assertEq([s.w, s.h], [32, 32], name);
    s.frames.idle.forEach((rows, i) => {
      const at = (x, y) => (y < 0 || y >= 32 || x < 0 || x >= 32 ? '.' : rows[y][x]);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const c = rows[y][x];
        if (c === '.') continue;
        if (x === 0 || y === 0 || x === 31 || y === 31) throw new Error(`${key}[${i}] touches the edge at (${x},${y})`);
        if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
          throw new Error(`${key}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
        }
      }
      const used = new Set(rows.join('').replace(/\./g, ''));
      assert(used.size >= 7, `${key}[${i}] uses only ${used.size} colours`);
      assert([...used].some(c => PALETTE_KEYS.indexOf(c) >= 16), `${key}[${i}] uses no added colour`);
    });
  }
});
test('sprites: all 11 bosses are 48x48 with a closed outline, transparent border, extended-palette shading and idle motion', () => {
  const names = enemyNames(BOSSES);
  assertEq(names.length, 11);
  for (const name of names) {
    const key = spriteKeyForEnemy(name);
    const s = BASE_SPRITES[key];
    assertEq([s.w, s.h], [48, 48], name);
    assertEq(s.frames.idle.length, 2, name);
    assert(s.frames.idle[0].join('') !== s.frames.idle[1].join(''), `${key} idle frames differ`);
    s.frames.idle.forEach((rows, i) => {
      assertEq(rows.length, 48, `${key}[${i}] rows`);
      const at = (x, y) => (y < 0 || y >= 48 || x < 0 || x >= 48 ? '.' : rows[y][x]);
      for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
        const c = rows[y][x];
        if (c === '.') continue;
        if (x === 0 || y === 0 || x === 47 || y === 47) throw new Error(`${key}[${i}] touches the edge at (${x},${y})`);
        if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
          throw new Error(`${key}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
        }
      }
      const used = new Set(rows.join('').replace(/\./g, ''));
      assert(used.size >= 8, `${key}[${i}] uses only ${used.size} colours`);
      assert([...used].some(c => PALETTE_KEYS.indexOf(c) >= 16), `${key}[${i}] uses no added colour`);
    });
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

// Male human heroes (heroes_m.js): same rules as the heroines.
const MALE_KEYS = HUMAN_CLASSES.map(id => `${id}_m`);
test('sprites: the five male heroes are 48x48, idle x2 + attack, frames differ, outline closed, palette-only, on the floor', () => {
  assertEq(Object.keys(MALE_HERO_SPRITES), MALE_KEYS, 'keys = human classes + _m, same order');
  for (const key of MALE_KEYS) {
    const s = MALE_HERO_SPRITES[key];
    assert(SPRITES[key] === s || SPRITES[key] === HD_HERO_SPRITES[key], `${key} registered`);
    assertEq([s.w, s.h], [48, 48], key);
    assertEq(s.frames.idle.length, 2, key); assertEq(s.frames.attack.length, 1, key);
    const [a, b] = s.frames.idle.map(f => f.join(''));
    const atk = s.frames.attack[0].join('');
    assert(a !== b, `${key} idle frames differ`);
    assert(atk !== a && atk !== b, `${key} attack differs`);
    assert(atk !== CHARACTER_SPRITES[key.slice(0, -2)].frames.attack[0].join(''), `${key} is not the female sprite`);
    for (const [fname, frames] of Object.entries(s.frames)) frames.forEach((rows, i) => {
      assertEq(rows.length, 48, `${key}.${fname}[${i}] rows`);
      const at = (x, y) => (y < 0 || y >= 48 || x < 0 || x >= 48 ? '.' : rows[y][x]);
      const used = new Set();
      for (let y = 0; y < 48; y++) {
        assertEq(rows[y].length, 48, `${key}.${fname}[${i}] row ${y}`);
        for (let x = 0; x < 48; x++) {
          const c = rows[y][x];
          if (c === '.') continue;
          assert(PALETTE_KEYS.includes(c), `${key} uses palette keys only ('${c}')`);
          used.add(c);
          if (x === 0 || y === 0 || x === 47 || y === 47) throw new Error(`${key}.${fname}[${i}] touches the edge at (${x},${y})`);
          if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
            throw new Error(`${key}.${fname}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
          }
        }
      }
      assert(used.size >= 8, `${key} uses only ${used.size} colours`);
      assert([...used].some(c => PALETTE_KEYS.indexOf(c) >= 16), `${key} uses an added colour`);
      const filled = rows.map(r => /[^.]/.test(r));
      const top = filled.indexOf(true), bottom = filled.lastIndexOf(true);
      assert(bottom >= 44 && bottom <= 46, `${key} stands on the floor (row ${bottom})`);
      assert(bottom - top >= 28, `${key} is tall enough`);
    });
  }
  assert(PALETTE.length <= 32, 'palette stays within 32 colours');
});
test('sprites: gallery shows a male row with the five male heroes', () => {
  const root = document.createElement('div');
  renderGallery(root, {}, { go() {} });
  const keys = [...root.querySelectorAll('.sprite')].map(e => e.dataset.sprite);
  for (const k of MALE_KEYS) assert(keys.includes(k), `gallery has ${k}`);
});

// Evolution forms (evolutions.js): skeleton / slime_hero / robot stage 2 + 3, same rules as the heroes.
const EVO_KEYS = ['skeleton_2', 'skeleton_3', 'slime_hero_2', 'slime_hero_3', 'robot_2', 'robot_3'];
test('sprites: the six evolution forms are 48x48, idle x2 + attack, frames differ, outline closed, palette-only, on the floor', () => {
  assertEq(Object.keys(EVOLUTION_SPRITES), EVO_KEYS, 'keys = <id>_<stage>, in order');
  for (const key of EVO_KEYS) {
    const s = EVOLUTION_SPRITES[key];
    assert(SPRITES[key] === s || SPRITES[key] === HD_HERO_SPRITES[key], `${key} registered`);
    assertEq([s.w, s.h], [48, 48], key);
    assertEq(s.frames.idle.length, 2, key); assertEq(s.frames.attack.length, 1, key);
    const [a, b] = s.frames.idle.map(f => f.join(''));
    const atk = s.frames.attack[0].join('');
    assert(a !== b, `${key} idle frames differ`);
    assert(atk !== a && atk !== b, `${key} attack differs`);
    const base = CHARACTER_SPRITES[key.slice(0, -2)];
    assert(base && a !== base.frames.idle[0].join('') && atk !== base.frames.attack[0].join(''), `${key} is not the base sprite`);
    for (const [fname, frames] of Object.entries(s.frames)) frames.forEach((rows, i) => {
      assertEq(rows.length, 48, `${key}.${fname}[${i}] rows`);
      const at = (x, y) => (y < 0 || y >= 48 || x < 0 || x >= 48 ? '.' : rows[y][x]);
      const used = new Set();
      for (let y = 0; y < 48; y++) {
        assertEq(rows[y].length, 48, `${key}.${fname}[${i}] row ${y}`);
        for (let x = 0; x < 48; x++) {
          const c = rows[y][x];
          if (c === '.') continue;
          assert(PALETTE_KEYS.includes(c), `${key} uses palette keys only ('${c}')`);
          used.add(c);
          if (x === 0 || y === 0 || x === 47 || y === 47) throw new Error(`${key}.${fname}[${i}] touches the edge at (${x},${y})`);
          if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
            throw new Error(`${key}.${fname}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
          }
        }
      }
      assert(used.size >= 8, `${key} uses only ${used.size} colours`);
      assert([...used].some(c => PALETTE_KEYS.indexOf(c) >= 16), `${key} uses an added colour`);
      const filled = rows.map(r => /[^.]/.test(r));
      const top = filled.indexOf(true), bottom = filled.lastIndexOf(true);
      assert(bottom >= 44 && bottom <= 46, `${key} stands on the floor (row ${bottom})`);
      assert(bottom - top >= 28, `${key} is tall enough`);
    });
  }
  assert(PALETTE.length <= 32, 'palette stays within 32 colours');
});
test('sprites: gallery shows an evolution row per non-human hero (stage 1 -> 2 -> 3)', () => {
  const root = document.createElement('div');
  renderGallery(root, {}, { go() {} });
  for (const id of ['skeleton', 'slime_hero', 'robot']) {
    const row = root.querySelector(`[data-evolution="${id}"]`);
    assert(row, `evolution row for ${id}`);
    const keys = [...new Set([...row.querySelectorAll('.sprite')].map(e => e.dataset.sprite))];
    assertEq(keys, [id, `${id}_2`, `${id}_3`], `${id} row order`);
  }
  assert([...root.querySelectorAll('h3')].some(e => e.textContent.includes('진화')), 'section 진화');
});

test('sprites: HD heroes are 96x96 at density 2 (shown as 48x48), idle x2 + attack, outline closed, palette-only, on the floor', () => {
  const keys = Object.keys(HD_HERO_SPRITES);
  assert(keys.length >= 16, `${keys.length} HD heroes`);
  for (const key of keys) {
    const s = HD_HERO_SPRITES[key];
    assert(SPRITES[key] === s, `${key} replaces the 48x48 grid`);
    assertEq([s.w, s.h, s.dens], [96, 96, 2], key);
    assertEq(s.frames.idle.length, 2, key); assertEq(s.frames.attack.length, 1, key);
    const [a, b] = s.frames.idle.map(f => f.join(''));
    assert(a !== b && s.frames.attack[0].join('') !== a, `${key} frames differ`);
    for (const [fname, frames] of Object.entries(s.frames)) frames.forEach((rows, i) => {
      assertEq(rows.length, 96, `${key}.${fname}[${i}] rows`);
      const at = (x, y) => (y < 0 || y >= 96 || x < 0 || x >= 96 ? '.' : rows[y][x]);
      const used = new Set();
      for (let y = 0; y < 96; y++) {
        assertEq(rows[y].length, 96, `${key}.${fname}[${i}] row ${y}`);
        for (let x = 0; x < 96; x++) {
          const c = rows[y][x];
          if (c === '.') continue;
          assert(PALETTE_KEYS.includes(c), `${key} uses palette keys only ('${c}')`);
          used.add(c);
          if (x === 0 || y === 0 || x === 95 || y === 95) throw new Error(`${key}.${fname}[${i}] touches the edge at (${x},${y})`);
          if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
            throw new Error(`${key}.${fname}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
          }
        }
      }
      assert(used.size >= 8, `${key} uses only ${used.size} colours`);
      const filled = rows.map(r => /[^.]/.test(r));
      const top = filled.indexOf(true), bottom = filled.lastIndexOf(true);
      assert(bottom >= 88 && bottom <= 93, `${key} stands on the floor (row ${bottom})`);
      assert(bottom - top >= 50, `${key} is tall enough`);
    });
    const el = spriteEl(key, { scale: 2 });
    assertEq([el.style.width, el.style.height], ['96px', '96px'], `${key} shows in a 48x48 box`);
    assertEq(el.style.getPropertyValue('--sw'), '48', `${key} --sw`);
  }
});

const checkHdEnemies = (table, enemies, dens, minCount) => {
  const keys = Object.keys(table);
  assert(keys.length >= minCount, `${keys.length} HD sprites`);
  const enemyKeys = new Set(enemyNames(enemies).map(spriteKeyForEnemy));
  for (const key of keys) {
    const s = table[key];
    assert(enemyKeys.has(key), `${key} is an enemy sprite key`);
    assert(SPRITES[key] === s, `${key} replaces the base grid`);
    assertEq([s.w, s.h, s.dens], [96, 96, dens], key);
    assertEq(Object.keys(s.frames), ['idle'], key);
    assertEq(s.frames.idle.length, 2, key);
    assert(s.frames.idle[0].join('') !== s.frames.idle[1].join(''), `${key} idle frames differ`);
    s.frames.idle.forEach((rows, i) => {
      assertEq(rows.length, 96, `${key}[${i}] rows`);
      const at = (x, y) => (y < 0 || y >= 96 || x < 0 || x >= 96 ? '.' : rows[y][x]);
      const used = new Set();
      for (let y = 0; y < 96; y++) {
        assertEq(rows[y].length, 96, `${key}[${i}] row ${y}`);
        for (let x = 0; x < 96; x++) {
          const c = rows[y][x];
          if (c === '.') continue;
          assert(PALETTE_KEYS.includes(c), `${key} uses palette keys only ('${c}')`);
          used.add(c);
          if (x === 0 || y === 0 || x === 95 || y === 95) throw new Error(`${key}[${i}] touches the edge at (${x},${y})`);
          if (c !== '0' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '.')) {
            throw new Error(`${key}[${i}] (${x},${y}) '${c}' touches transparency without outline`);
          }
        }
      }
      assert(used.size >= 8, `${key}[${i}] uses only ${used.size} colours`);
      const filled = rows.map(r => /[^.]/.test(r));
      const bottom = filled.lastIndexOf(true);
      assert(bottom >= 88 && bottom <= 93, `${key}[${i}] stands on the floor (row ${bottom})`);
    });
    const box = 96 / dens;
    const el = spriteEl(key, { scale: 3 });
    assertEq([el.style.width, el.style.height], [`${box * 3}px`, `${box * 3}px`], `${key} shows in a ${box}x${box} box`);
  }
};

test('sprites: HD monsters are 96x96 at density 3 (shown as 32x32), idle x2 that differ, outline closed, palette-only, on the floor', () => {
  checkHdEnemies(HD_MONSTER_SPRITES, MONSTERS, 3, 30);
});

test('sprites: HD bosses are 96x96 at density 2 (shown as 48x48), same checks', () => {
  checkHdEnemies(HD_BOSS_SPRITES, BOSSES, 2, 11);
});
