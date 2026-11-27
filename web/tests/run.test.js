import { test, assert, assertEq } from './harness.js';
import { B } from '../js/balance.js';
import { getItem } from '../js/items.js';
import { setQuestion } from '../js/combat.js';
import { defaultMeta, recordAnswer, onZoneCleared, applyPlacement, endRun, buyUnlock, META_UNLOCKS } from '../js/meta.js';
import { newRun, startFloor, gainExp, onAnswered, afterBattle, chooseReward, useToolInRun, nextQuestion, useHintInRun, floorHealAmount,
  ownedItems, equipItem, addItem, migrateRun, weaponId, TOOL_CAP } from '../js/run.js';
import { priceOf } from '../js/items.js';
import { CHARACTERS } from '../js/characters.js';

const meta = () => defaultMeta();

test('start level bonus', () => {
  const r = newRun('adventurer', 5, meta(), 1);
  assertEq(r.level, 16); assertEq(r.player.maxHp, 30 + 15 * 5); assertEq(r.player.atk, 10 + 15 * 2);
  assertEq(r.status, 'battle'); assertEq(r.zone, 5); assertEq(r.floor, 1);
  assertEq(JSON.parse(JSON.stringify(r)), r);
});
test('character stats', () => {
  const s = newRun('skeleton', 0, meta(), 1);
  assertEq(s.player.maxHp, Math.round(30 * 0.75)); assertEq(s.player.revivesLeft, 1);
  assertEq(newRun('adventurer', 0, meta(), 1).player.hintsLeft, 1);
});
test('meta unlock effects apply', () => {
  let m = { ...meta(), points: 1000 };
  for (const u of META_UNLOCKS) m = buyUnlock(m, u.id);
  const r = newRun('adventurer', 0, m, 1);
  const hpB = META_UNLOCKS.reduce((s, u) => s + (u.effect.maxHp || 0), 0);
  const atkB = META_UNLOCKS.reduce((s, u) => s + (u.effect.atk || 0), 0);
  assertEq(r.player.maxHp, 30 + hpB); assertEq(r.player.atk, 10 + atkB);
  assertEq(weaponId(r), 'iron_sword'); assertEq(r.tools, ['potion', 'eraser']); assert(!('items' in r));
});
test('level up stats', () => {
  let r = newRun('adventurer', 0, meta(), 1);
  r = { ...r, player: { ...r.player, hp: 10 } };
  r = gainExp(r, 25); // lv1 needs 10, lv2 needs 20 -> level 2 with 15 left
  assertEq(r.level, 2); assertEq(r.exp, 15); assertEq(r.expGained, 25);
  assertEq(r.player.maxHp, 35); assertEq(r.player.atk, 12); assertEq(r.player.hp, 15);
  r = gainExp(r, 5); assertEq(r.level, 3);
});
test('level up in battle updates battle.player', () => {
  let r = startFloor(newRun('adventurer', 0, meta(), 1));
  r = gainExp(r, 10);
  assertEq(r.battle.player.maxHp, 35); assertEq(r.player, r.battle.player);
});
test('onAnswered rewards and wrong notes', () => {
  let r = startFloor(newRun('adventurer', 0, meta(), 1));
  r = { ...r, battle: setQuestion(r.battle, 'q1', { choices: ['a', 'b'], answerIndex: 0 }) };
  const ok = { battle: { ...r.battle, question: null }, result: { correct: true, killed: false, died: false, expMul: 2 } };
  const r2 = onAnswered(r, ok, { id: 'q1' });
  assertEq(r2.exp, 4); assertEq(r2.status, 'battle');
  const bad = { battle: r.battle, result: { correct: false, killed: false, died: false, expMul: 1 } };
  const r3 = onAnswered(onAnswered(r, bad, { id: 'q9' }), bad, { id: 'q9' });
  assertEq(r3.wrongThisRun, ['q9']);
});
test('kill -> reward, boss floor advances zone', () => {
  let r = startFloor(newRun('adventurer', 0, meta(), 1));
  const win = { battle: r.battle, result: { correct: true, killed: true, died: false, expMul: 1 } };
  r = onAnswered(r, win, { id: 'q' });
  assertEq(r.status, 'reward'); assertEq(r.pendingRewards.length, 3);
  r = chooseReward(r, r.pendingRewards[0]);
  assertEq(r.floor, 2); assertEq(r.status, 'battle'); assertEq(r.battle, null); assertEq(ownedItems(r).length + r.tools.length, 1);
  r = { ...r, floor: B.floorsPerZone };
  r = startFloor(r);
  r = afterBattle(r, true);
  assertEq(r.zonesClearedThisRun, [0]);
  r = chooseReward(r, null);
  assertEq(r.zone, 1); assertEq(r.floor, 1); assertEq(ownedItems(r).length + r.tools.length, 1); assertEq(r.pendingRewards, null);
});
test('chooseReward rejects non-offered id', () => {
  const r = afterBattle(startFloor(newRun('adventurer', 0, meta(), 1)), true);
  let threw = false;
  try { chooseReward(r, 'nope'); } catch (e) { threw = true; }
  assert(threw);
});
test('zone7 boss clears run', () => {
  let r = newRun('adventurer', 7, meta(), 1);
  r = startFloor({ ...r, floor: B.floorsPerZone });
  r = afterBattle(r, true);
  r = chooseReward(r, r.pendingRewards[0]);
  assertEq(r.status, 'cleared'); assertEq(r.zonesClearedThisRun, [7]);
});
test('death sets dead', () => {
  let r = startFloor(newRun('adventurer', 0, meta(), 1));
  r = afterBattle(r, false);
  assertEq(r.status, 'dead'); assertEq(r.battle, null);
});
test('useToolInRun consumes one tool', () => {
  let r = startFloor(newRun('adventurer', 0, meta(), 1));
  r = { ...r, tools: ['potion', 'potion', 'eraser'] };
  r = { ...r, battle: { ...r.battle, player: { ...r.battle.player, hp: 5 } } };
  r = useToolInRun(r, 'potion');
  assertEq(r.tools, ['potion', 'eraser']); assert(r.battle.player.hp > 5); assertEq(r.player, r.battle.player);
  const same = useToolInRun(r, 'iron_sword'); assertEq(same.tools, r.tools);
});
test('rng state advances and is deterministic', () => {
  const a = startFloor(newRun('adventurer', 0, meta(), 7)), b = startFloor(newRun('adventurer', 0, meta(), 7));
  assertEq(a, b); assert(a.rngState !== newRun('adventurer', 0, meta(), 7).rngState);
});

test('wrong note add/clear', () => {
  let m = recordAnswer(meta(), 'x', false);
  assertEq(m.wrongNotes.x, B.wrongNoteClearAfter);
  m = recordAnswer(m, 'x', true); assertEq(m.wrongNotes.x, 1);
  m = recordAnswer(m, 'x', true); assertEq('x' in m.wrongNotes, false);
  assertEq(recordAnswer(meta(), 'y', true).wrongNotes, {});
});
test('zone7 unlock only after zone6 cleared', () => {
  let m = meta();
  for (let z = 0; z < 6; z++) { m = onZoneCleared(m, z); assert(!m.unlockedZones.includes(7)); }
  m = onZoneCleared(m, 6); assert(m.unlockedZones.includes(7));
  assert(!onZoneCleared(m, 7).unlockedZones.includes(8));
});
test('endRun accumulates exp, points, zones', () => {
  const m = endRun(meta(), { expGained: 50, zonesClearedThisRun: [0, 1] });
  assertEq(m.totalExp, 50); assertEq(m.points, 50); assertEq(m.clearedZones, [0, 1]); assert(m.unlockedZones.includes(2));
});
test('buyUnlock', () => {
  const u = META_UNLOCKS[0];
  assertEq(buyUnlock(meta(), u.id), meta());
  const m = buyUnlock({ ...meta(), points: u.cost + 3 }, u.id);
  assertEq(m.points, 3); assertEq(m.unlocks, [u.id]);
  assertEq(buyUnlock(m, u.id), m);
  for (const x of META_UNLOCKS) if (x.effect.startItem) assert(getItem(x.effect.startItem));
});
test('applyPlacement', () => {
  assertEq(applyPlacement(meta(), 3).unlockedZones, [0, 1, 2, 3]);
  assertEq(applyPlacement(meta(), 9).unlockedZones, [0, 1, 2, 3, 4, 5, 6]);
  assertEq(applyPlacement(meta(), 0).placementDone, true);
});

// ---- Task 8 additions: nextQuestion, useHintInRun, status guards ----
const fakeZone = (n) => ({ zone: 0, items: Array.from({ length: n }, (_, i) => ({ id: `z${i}`, type: 'kana', prompt: `p${i}`, answer: `a${i}`, distractors: [`x${i}`, `y${i}`, `w${i}`, `v${i}`], gloss: '' })) });

test('nextQuestion sets a question from the zone and advances rng', () => {
  const zd = fakeZone(30);
  const r0 = startFloor(newRun('adventurer', 0, meta(), 3));
  const r = nextQuestion(r0, zd, {});
  const q = r.battle.question;
  const item = zd.items.find(i => i.id === q.itemId);
  assert(item, 'itemId from zone');
  assertEq(q.choices.length, 4); assertEq(q.choices[q.answerIndex], item.answer);
  assert(!q.choices.includes(null), 'no removed choices');
  assert(r.rngState !== r0.rngState, 'rng advanced');
  assertEq(r.recentIds, [item.id]);
  assertEq(nextQuestion(r0, zd, {}), r, 'deterministic');
  assertEq(JSON.parse(JSON.stringify(r)), r);
});
test('nextQuestion avoids recent repeats and caps recentIds at 20', () => {
  const zd = fakeZone(25);
  let r = startFloor(newRun('adventurer', 0, meta(), 11));
  const seen = [];
  for (let k = 0; k < 21; k++) { r = nextQuestion(r, zd, {}); seen.push(r.battle.question.itemId); }
  assertEq(new Set(seen).size, 21, 'no repeat within 21 picks of 25');
  assertEq(r.recentIds.length, 20); assertEq(r.recentIds[19], seen[20]);
});
test('nextQuestion honours explicit recentIds and is a no-op without a battle', () => {
  const zd = fakeZone(3);
  const r0 = startFloor(newRun('adventurer', 0, meta(), 5));
  for (let s = 0; s < 10; s++) {
    const r = nextQuestion({ ...r0, rngState: s }, zd, {}, ['z0', 'z1']);
    assertEq(r.battle.question.itemId, 'z2');
  }
  const nb = newRun('adventurer', 0, meta(), 5);
  assertEq(nextQuestion(nb, zd, {}), nb);
});
test('useHintInRun removes one wrong choice and spends a hint', () => {
  let r = nextQuestion(startFloor(newRun('adventurer', 0, meta(), 2)), fakeZone(10), {});
  const h = useHintInRun(r);
  assertEq(h.battle.question.choices.filter(c => c === null).length, 1);
  assertEq(h.battle.question.choices[h.battle.question.answerIndex], r.battle.question.choices[r.battle.question.answerIndex]);
  assertEq(h.player.hintsLeft, 0); assertEq(h.player, h.battle.player);
  assert(h.rngState !== r.rngState);
  assertEq(useHintInRun(h), h, 'no hints left: unchanged');
});
test('afterBattle is a no-op unless in a live battle', () => {
  const r = afterBattle(startFloor(newRun('adventurer', 0, meta(), 1)), true);
  assertEq(r.status, 'reward');
  assertEq(afterBattle(r, true), r, 'second win does not re-roll');
  assertEq(afterBattle(r, false), r, 'cannot die on reward screen');
  const nb = newRun('adventurer', 0, meta(), 1);
  assertEq(afterBattle(nb, true), nb, 'no battle -> no-op');
});
test('chooseReward throws unless status is reward', () => {
  let r = afterBattle(startFloor(newRun('adventurer', 0, meta(), 1)), true);
  const next = chooseReward(r, null);
  assertEq(next.floor, 2);
  let threw = false;
  try { chooseReward(next, null); } catch (e) { threw = true; }
  assert(threw, 'double choose must throw');
});
test('leaving the reward screen heals 15% of max HP (capped)', () => {
  let r = startFloor(newRun('adventurer', 2, meta(), 1)); // maxHp 60
  const win = { battle: r.battle, result: { correct: true, killed: true, died: false, expMul: 0 } };
  r = onAnswered(r, win, { id: 'q' });
  assertEq(r.status, 'reward');
  const max = r.player.maxHp;
  const low = { ...r, player: { ...r.player, hp: 10 } };
  assertEq(floorHealAmount(low.player), Math.round(max * 0.15));
  assertEq(chooseReward(low, null).player.hp, 10 + Math.round(max * 0.15));
  assertEq(chooseReward(low, low.pendingRewards[0]).player.hp, 10 + Math.round(max * 0.15));
  const near = { ...r, player: { ...r.player, hp: max - 2 } };
  assertEq(chooseReward(near, null).player.hp, max);
  assertEq(floorHealAmount({ hp: max, maxHp: max }), 0);
});

// ---- economy/equipment (Task 1) ----
test('newRun has the equipment run shape', () => {
  const r = newRun('adventurer', 0, meta(), 1);
  assertEq(r.gold, 0);
  assertEq(r.equip, { weapon: null, armor: null, accessory: null });
  assertEq(r.abilities, []); assertEq(r.tools, []); assertEq(r.powers, []); assertEq(r.powerUses, {});
  assert(!('items' in r), 'no legacy items');
  assertEq(ownedItems(r), []);
});
test('equipItem replaces the slot; addItem routes by kind', () => {
  let r = newRun('adventurer', 0, meta(), 1);
  r = equipItem(r, 'iron_sword');
  assertEq(r.equip.weapon, { id: 'iron_sword', potential: null });
  r = equipItem(r, 'heavy_club');
  assertEq(r.equip.weapon, { id: 'heavy_club', potential: null });
  r = addItem(r, 'leather_armor'); r = addItem(r, 'lucky_coin');
  assertEq(r.equip, { weapon: { id: 'heavy_club', potential: null }, armor: 'leather_armor', accessory: 'lucky_coin' });
  r = addItem(r, 'mithril_armor');
  assertEq(r.equip.armor, 'mithril_armor');
  r = addItem(r, 'hourglass'); r = addItem(r, 'potion');
  assertEq(r.abilities, ['hourglass']); assertEq(r.tools, ['potion']);
  assertEq(ownedItems(r).map(i => i.id), ['heavy_club', 'mithril_armor', 'lucky_coin', 'hourglass']);
  assertEq(equipItem(r, 'potion'), r, 'tools cannot be equipped');
  assertEq(addItem(r, 'nope'), r, 'unknown id is a no-op');
});
test('tool inventory caps at 6', () => {
  assertEq(TOOL_CAP, 6);
  let r = newRun('adventurer', 0, meta(), 1);
  for (let i = 0; i < 8; i++) r = addItem(r, 'potion');
  assertEq(r.tools.length, 6);
});
test('full tool bag: rewards offer no tools', () => {
  let r = newRun('adventurer', 0, meta(), 1);
  for (let i = 0; i < 6; i++) r = addItem(r, 'eraser');
  for (let s = 1; s <= 40; s++) {
    const w = afterBattle(startFloor({ ...r, rngState: s }), true);
    assert(w.pendingRewards.every(id => getItem(id).kind !== 'tool'), 'no tool offered');
  }
});
test('rewards can offer armor and accessories; equipped items are not re-offered', () => {
  const r = equipItem(newRun('adventurer', 0, meta(), 1), 'leather_armor');
  const kinds = new Set();
  for (let s = 1; s <= 200; s++) {
    const w = afterBattle(startFloor({ ...r, rngState: s }), true);
    for (const id of w.pendingRewards) kinds.add(getItem(id).kind);
    assert(!w.pendingRewards.includes('leather_armor'), 'equipped not offered');
  }
  assert(kinds.has('armor') && kinds.has('accessory'), [...kinds].join());
});
test('choosing a slot reward equips it, replacing', () => {
  let r = equipItem(startFloor(newRun('adventurer', 0, meta(), 1)), 'iron_sword');
  r = afterBattle(r, true);
  r = { ...r, pendingRewards: ['heavy_club', 'potion', 'hourglass'] };
  assertEq(weaponId(chooseReward(r, 'heavy_club')), 'heavy_club');
  assertEq(chooseReward(r, 'potion').tools, ['potion']);
  assertEq(chooseReward(r, 'hourglass').abilities, ['hourglass']);
});
test('goldPerKill grows with zone, boss pays more, a zone buys 3-5 commons', () => {
  for (let z = 0; z < 8; z++) {
    assert(B.goldPerKill(z, 5, true) > B.goldPerKill(z, 4, false), 'boss bonus');
    if (z) assert(B.goldPerKill(z, 1, false) > B.goldPerKill(z - 1, 1, false), 'zone growth');
    let zoneGold = B.goldPerKill(z, 5, true);
    for (let f = 1; f <= 4; f++) zoneGold += B.goldPerKill(z, f, false);
    const common = priceOf(getItem('iron_sword'), z);
    assert(zoneGold >= 3 * common && zoneGold <= 5 * common, `zone ${z}: ${zoneGold} vs ${common}`);
  }
});
test('arriving at the floor-3 merchant affords ~2 common items (zones 0, 3, 7)', () => {
  for (const z of [0, 3, 7]) {
    const arrival = B.goldPerKill(z, 1, false) + B.goldPerKill(z, 2, false) + B.goldPerKill(z, 3, false);
    const common = priceOf(getItem('iron_sword'), z);
    assert(arrival >= 2 * common && arrival < 2.5 * common, `zone ${z}: ${arrival} vs ${common}`);
  }
});
test('gold on kill, multiplicative with character and goldMul hooks', () => {
  const win = (r) => ({ battle: r.battle, result: { correct: true, killed: true, died: false, expMul: 1 } });
  const r = startFloor(newRun('adventurer', 1, meta(), 1));
  const base = B.goldPerKill(1, 1, false);
  assertEq(onAnswered(r, win(r), { id: 'q' }).gold, base);
  const nokill = { battle: r.battle, result: { correct: true, killed: false, died: false, expMul: 1 } };
  assertEq(onAnswered(r, nokill, { id: 'q' }).gold, 0);
  const coin = equipItem(r, 'lucky_coin');
  assertEq(onAnswered(coin, win(coin), { id: 'q' }).gold, Math.round(base * 1.25));
  const orig = CHARACTERS.adventurer.goldMul;
  try {
    CHARACTERS.adventurer.goldMul = 1.5;
    assertEq(onAnswered(coin, win(coin), { id: 'q' }).gold, Math.round(base * 1.5 * 1.25));
  } finally { CHARACTERS.adventurer.goldMul = orig; }
  const boss = startFloor({ ...newRun('adventurer', 1, meta(), 1), floor: B.floorsPerZone, gold: 7 });
  assertEq(onAnswered(boss, win(boss), { id: 'q' }).gold, 7 + B.goldPerKill(1, 5, true));
});
test('life pendant doubles the floor heal', () => {
  let r = afterBattle(startFloor(newRun('adventurer', 2, meta(), 1)), true);
  const max = r.player.maxHp;
  r = equipItem({ ...r, player: { ...r.player, hp: 10 } }, 'life_pendant');
  assertEq(floorHealAmount(r.player, ownedItems(r)), Math.round(max * 0.3));
  assertEq(chooseReward(r, null).player.hp, 10 + Math.round(max * 0.3));
});
test('migrateRun converts a legacy items run', () => {
  const legacy = {
    ...startFloor(newRun('adventurer', 2, meta(), 1)), gold: 3,
    items: ['iron_sword', 'potion', 'reading_blade', 'hourglass', 'eraser', 'heavy_club', 'half_strike'],
  };
  for (const k of ['equip', 'abilities', 'tools', 'powers', 'powerUses']) delete legacy[k];
  const m = migrateRun(legacy);
  assert(!('items' in m), 'items deleted');
  assertEq(m.equip, { weapon: { id: 'iron_sword', potential: null }, armor: null, accessory: null });
  assertEq(m.tools, ['potion', 'eraser']);
  assertEq(m.abilities, ['hourglass', 'half_strike']);
  assertEq(m.powers, []); assertEq(m.powerUses, {});
  const sold = Math.floor(priceOf(getItem('reading_blade'), 2) / 2) + Math.floor(priceOf(getItem('heavy_club'), 2) / 2);
  assertEq(m.gold, 3 + sold);
  assertEq(JSON.parse(JSON.stringify(m)), m);
  assertEq(migrateRun(m), m, 'idempotent');
  assertEq(legacy.items.length, 7, 'input not mutated');
});
test('migrateRun: tool overflow sells for gold; missing fields default', () => {
  const legacy = { character: 'robot', zone: 0, floor: 1, items: Array(8).fill('potion').concat(['nope']) };
  const m = migrateRun(legacy);
  assertEq(m.tools.length, 6);
  assertEq(m.gold, 2 * Math.floor(priceOf(getItem('potion'), 0) / 2));
  assertEq(m.equip, { weapon: null, armor: null, accessory: null });
  assertEq(m.abilities, []);
});
test('migrateRun sanitises new-format runs (caps, wrong kinds, duplicates)', () => {
  const base = newRun('adventurer', 1, meta(), 1);
  const bad = {
    ...base,
    equip: { weapon: 'leather_armor', armor: 'chain_armor', accessory: 'nope' },
    tools: Array(9).fill('potion').concat(['iron_sword']),
    abilities: ['hourglass', 'hourglass', 'iron_sword', 'nope', 'half_strike'],
    powers: ['p1', 'p2', 'p3'],
  };
  const m = migrateRun(bad);
  assertEq(m.equip, { weapon: null, armor: 'chain_armor', accessory: null });
  assertEq(m.tools, Array(TOOL_CAP).fill('potion'));
  assertEq(m.abilities, ['hourglass', 'half_strike']);
  assert(m.powers.length <= 2, 'powers capped');
  assertEq(migrateRun(m), m, 'idempotent');
  assertEq(bad.tools.length, 10, 'input not mutated');
});
test('new characters in a run: mage hp x0.8, rogue hp x0.85 and gold x1.25, battles start with fresh character state', () => {
  const adv = newRun('adventurer', 0, meta(), 1), mage = newRun('mage', 0, meta(), 1);
  assertEq(mage.player.maxHp, Math.round(adv.player.maxHp * 0.8));
  assertEq(newRun('rogue', 0, meta(), 1).player.maxHp, Math.round(adv.player.maxHp * 0.85));
  for (const id of ['mage', 'rogue', 'archer']) assertEq(newRun(id, 0, meta(), 1).player.hintsLeft, CHARACTERS[id].hintsPerFloor);
  const r = startFloor(newRun('rogue', 1, meta(), 1));
  const win = { battle: r.battle, result: { correct: true, killed: true, died: false, expMul: 1 } };
  assertEq(onAnswered(r, win, { id: 'q' }).gold, Math.round(B.goldPerKill(1, 1, false) * 1.25));
  const b = startFloor(newRun('mage', 0, meta(), 1)).battle;
  assertEq(b.turns, 0);
});
test('per-zone charges: mage barrier / rogue dodge start full, persist across floors, refill on the next zone', () => {
  assertEq([newRun('mage', 0, meta(), 1).player.barriersLeft, newRun('rogue', 2, meta(), 1).player.dodgesLeft], [1, 1]);
  assertEq([newRun('adventurer', 0, meta(), 1).player.barriersLeft, newRun('adventurer', 0, meta(), 1).player.dodgesLeft], [0, 0]);
  const spent = (r) => ({ ...r, player: { ...r.player, barriersLeft: 0, dodgesLeft: 0 } });
  const mid = chooseReward({ ...spent(newRun('mage', 0, meta(), 1)), status: 'reward', floor: 1, pendingRewards: [] }, null);
  assertEq([mid.floor, mid.player.barriersLeft], [2, 0], 'same zone: not refilled');
  const next = chooseReward({ ...spent(newRun('rogue', 0, meta(), 1)), status: 'reward', floor: B.floorsPerZone, pendingRewards: [] }, null);
  assertEq([next.zone, next.floor, next.player.dodgesLeft, next.player.barriersLeft], [1, 1, 1, 0], 'next zone: refilled');
});
