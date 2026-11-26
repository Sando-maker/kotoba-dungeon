import { test, assert, assertEq } from './harness.js';
import { makeRng } from '../js/rng.js';
import { ITEMS, getItem, rollRewards } from '../js/items.js';
import { CHARACTERS } from '../js/characters.js';

test('characters shape', () => {
  for (const id of ['adventurer', 'skeleton', 'robot']) {
    const c = CHARACTERS[id];
    assertEq(c.id, id);
    for (const k of ['hpMul', 'timeMul', 'hintsPerFloor', 'revives', 'comboBonus', 'comboCap', 'wrongNoteBonus']) assert(typeof c[k] === 'number', id + k);
    assert(c.name && c.desc);
  }
  assertEq(CHARACTERS.skeleton.revives, 1);
  assertEq(CHARACTERS.robot.wrongNoteBonus, 2);
  assertEq(CHARACTERS.robot.timeMul, 1.5);
});
test('items catalog valid', () => {
  const ids = new Set(ITEMS.map(i => i.id));
  assertEq(ids.size, ITEMS.length);
  for (const kind of ['weapon', 'tool', 'ability']) {
    const of = ITEMS.filter(i => i.kind === kind);
    assert(of.length >= 8, kind + ' count');
    assert(of.filter(i => i.rarity === 'rare').length >= 2, kind + ' rare');
  }
  for (const i of ITEMS) {
    assert(/^[a-z][a-z0-9_]*$/.test(i.id), i.id);
    assert(['common', 'rare'].includes(i.rarity), i.id);
    assert(i.name && i.desc, i.id);
    if (i.kind === 'tool') assert(typeof i.use === 'function', i.id + ' use');
  }
  for (const id of ['reading_blade', 'combo_gauntlet', 'eraser', 'skip_scroll', 'potion', 'half_strike', 'yoji_execute']) assert(getItem(id), id);
  assert(ITEMS.some(i => i.hooks && i.hooks.timeMul), 'has timeMul item');
});
test('rollRewards 3 distinct, boss has rare', () => {
  const r = makeRng(5);
  for (let i = 0; i < 200; i++) {
    const boss = i % 2 === 0;
    const rw = rollRewards(r, { boss });
    assertEq(rw.length, 3);
    assertEq(new Set(rw.map(x => x.id)).size, 3);
    if (boss) assert(rw.some(x => x.rarity === 'rare'), 'boss rare');
  }
});
test('rollRewards skips owned non-tools', () => {
  const r = makeRng(9);
  const owned = ITEMS.filter(i => i.kind !== 'tool').slice(0, 5).map(i => i.id);
  for (let i = 0; i < 100; i++) {
    const rw = rollRewards(r, { boss: i % 2 === 0 }, owned);
    assertEq(rw.length, 3);
    assert(rw.every(x => !owned.includes(x.id)), 'no owned');
  }
});
test('rollRewards weights commons over rares', () => {
  const r = makeRng(11);
  let rare = 0, total = 0;
  for (let i = 0; i < 400; i++) for (const x of rollRewards(r, { boss: false })) { total++; if (x.rarity === 'rare') rare++; }
  const ratio = rare / total;
  assert(ratio > 0.18 && ratio < 0.32, 'rare ratio ' + ratio);
});
