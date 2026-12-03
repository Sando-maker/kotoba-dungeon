import { test, assert, assertEq } from './harness.js';
import { makeRng } from '../js/rng.js';
import { ITEMS, getItem, rollRewards, priceOf } from '../js/items.js';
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
    assert(i.kind === 'power' ? i.rarity === 'legendary' : ['common', 'rare'].includes(i.rarity), i.id);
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
    if (boss) assert(rw.some(x => x.rarity === 'rare' || x.rarity === 'legendary'), 'boss rare');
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

// ---- economy/equipment (Task 1) ----
test('robot is now the Android; characters have goldMul', () => {
  assertEq(CHARACTERS.robot.name, '안드로이드');
  assert(CHARACTERS.robot.desc.includes('안드로이드'), 'desc');
  for (const c of Object.values(CHARACTERS)) assertEq(c.goldMul, { rogue: 1.25, pirate: 1.3 }[c.id] || 1, c.id);
});
test('armor and accessory catalog', () => {
  const armor = ITEMS.filter(i => i.kind === 'armor'), acc = ITEMS.filter(i => i.kind === 'accessory');
  assert(armor.length >= 6 && armor.length <= 8, 'armor count');
  assert(acc.length >= 5 && acc.length <= 6, 'accessory count');
  for (const i of [...armor, ...acc]) assert(i.hooks && Object.keys(i.hooks).length, i.id + ' hooks');
  const has = (h) => ITEMS.some(i => i.hooks && i.hooks[h]);
  for (const h of ['damageTakenMul', 'reflect', 'goldMul', 'extraSpins', 'floorHealMul', 'comboCapAdd']) assert(has(h), h);
  assertEq(getItem('thorn_armor').kind, 'ability');
  assertEq(ITEMS.filter(i => i.kind === 'weapon').length, 10);
  assertEq(getItem('leather_armor').hooks.damageTakenMul({}), 0.92);
  assertEq(getItem('chain_armor').hooks.damageTakenMul({}), 0.85);
  assert(!ITEMS.some(i => i.hooks && i.hooks.damageTakenFlat), 'armor is percentage-based (flat −N erased zone-0 hits)');
  assertEq(getItem('mithril_armor').hooks.damageTakenMul({}), 0.8);
  assertEq(getItem('lucky_coin').hooks.goldMul({}), 1.25);
  assertEq(getItem('gambler_dice').hooks.extraSpins({}), 1);
  assertEq(getItem('life_pendant').hooks.floorHealMul({}), 2);
  assertEq(getItem('combo_charm').hooks.comboCapAdd({}), 0.5);
});
test('priceOf: base by kind x (1 + zone*0.5), rare x2.5', () => {
  assertEq(priceOf(getItem('iron_sword'), 0), 20);
  assertEq(priceOf(getItem('iron_sword'), 2), 40);
  assertEq(priceOf(getItem('reading_blade'), 2), 100);
  assertEq(priceOf(getItem('potion'), 0), 10);
  assertEq(priceOf(getItem('elixir'), 4), 75);
  for (const i of ITEMS) for (let z = 0; z < 8; z++) assert(Number.isInteger(priceOf(i, z)) && priceOf(i, z) > 0, i.id);
});
test('rollRewards with toolsFull offers no tools', () => {
  const r = makeRng(3);
  for (let i = 0; i < 200; i++) assert(rollRewards(r, { boss: i % 2 === 0, toolsFull: true }).every(x => x.kind !== 'tool'));
});
