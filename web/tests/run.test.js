import { test, assert, assertEq } from './harness.js';
import { B } from '../js/balance.js';
import { getItem } from '../js/items.js';
import { setQuestion } from '../js/combat.js';
import { defaultMeta, recordAnswer, onZoneCleared, applyPlacement, endRun, buyUnlock, META_UNLOCKS } from '../js/meta.js';
import { newRun, startFloor, gainExp, onAnswered, afterBattle, chooseReward, useToolInRun } from '../js/run.js';

const meta = () => defaultMeta();

test('start level bonus', () => {
  const r = newRun('adventurer', 5, meta(), 1);
  assertEq(r.level, 16); assertEq(r.player.maxHp, 30 + 15 * 5); assertEq(r.player.atk, 10 + 15 * 2);
  assertEq(r.status, 'battle'); assertEq(r.zone, 5); assertEq(r.floor, 1);
  assertEq(JSON.parse(JSON.stringify(r)), r);
});
test('character stats', () => {
  const s = newRun('skeleton', 0, meta(), 1);
  assertEq(s.player.maxHp, Math.round(30 * 0.67)); assertEq(s.player.revivesLeft, 1);
  assertEq(newRun('adventurer', 0, meta(), 1).player.hintsLeft, 1);
});
test('meta unlock effects apply', () => {
  let m = { ...meta(), points: 1000 };
  for (const u of META_UNLOCKS) m = buyUnlock(m, u.id);
  const r = newRun('adventurer', 0, m, 1);
  const hpB = META_UNLOCKS.reduce((s, u) => s + (u.effect.maxHp || 0), 0);
  const atkB = META_UNLOCKS.reduce((s, u) => s + (u.effect.atk || 0), 0);
  assertEq(r.player.maxHp, 30 + hpB); assertEq(r.player.atk, 10 + atkB);
  assert(r.items.length === META_UNLOCKS.filter(u => u.effect.startItem).length);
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
  assertEq(r2.exp, 4); assertEq(r2.gold, 1); assertEq(r2.status, 'battle');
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
  assertEq(r.floor, 2); assertEq(r.status, 'battle'); assertEq(r.battle, null); assertEq(r.items.length, 1);
  r = { ...r, floor: B.floorsPerZone };
  r = startFloor(r);
  r = afterBattle(r, true);
  assertEq(r.zonesClearedThisRun, [0]);
  r = chooseReward(r, null);
  assertEq(r.zone, 1); assertEq(r.floor, 1); assertEq(r.items.length, 1); assertEq(r.pendingRewards, null);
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
  r = { ...r, items: ['potion', 'potion', 'iron_sword'] };
  r = { ...r, battle: { ...r.battle, player: { ...r.battle.player, hp: 5 } } };
  r = useToolInRun(r, 'potion');
  assertEq(r.items, ['potion', 'iron_sword']); assert(r.battle.player.hp > 5); assertEq(r.player, r.battle.player);
  const same = useToolInRun(r, 'iron_sword'); assertEq(same.items, r.items);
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
