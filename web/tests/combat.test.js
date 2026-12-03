import { test, assert, assertEq } from './harness.js';
import { makeRng } from '../js/rng.js';
import { B } from '../js/balance.js';
import { CHARACTERS } from '../js/characters.js';
import { getItem } from '../js/items.js';
import { startBattle, setQuestion, answer, makeEnemy, useTool, useHint, comboCapOf, MONSTERS, BOSSES } from '../js/combat.js';

const mkPlayer = (o = {}) => ({ hp: 100, maxHp: 100, atk: 10, revivesLeft: 0, hintsLeft: 1, ...o });
const mkEnemy = (o = {}) => ({ name: '슬라임', emoji: '🟢', hp: 1000, maxHp: 1000, atk: 7, boss: false, ...o });
const q = { id: 'q1', type: 'reading', answer: 'A' };
const mkCtx = (o = {}) => ({ item: q, isWrongNote: false, character: CHARACTERS.adventurer, ownedItems: [], ...o });
const withQ = (b) => setQuestion(b, 'q1', { choices: ['A', 'B', 'C', 'D'], answerIndex: 0 });
const fresh = (p, e) => withQ(startBattle(mkPlayer(p), mkEnemy(e)));
const deepFreeze = (o) => { Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v); return o; };

test('startBattle', () => {
  const b = startBattle(mkPlayer(), mkEnemy());
  assertEq(b.combo, 0); assertEq(b.question, null); assertEq(b.log, []);
});
test('correct deals atk damage', () => {
  const { battle, result } = answer(fresh(), 0, mkCtx());
  assertEq(result.correct, true); assertEq(result.damageDealt, 10);
  assertEq(battle.enemy.hp, 990); assertEq(battle.combo, 1); assertEq(battle.question, null);
  assertEq(result.expMul, 1);
});
test('combo increases damage up to cap', () => {
  let b = fresh();
  const dmg = [];
  for (let i = 0; i < 14; i++) {
    const r = answer(b, 0, mkCtx());
    dmg.push(r.result.damageDealt); b = withQ(r.battle);
  }
  assertEq(dmg.slice(0, 4), [10, 11, 12, 13]);
  assertEq(dmg[10], 20); assertEq(dmg[13], 20);
});
test('wrong resets combo and hurts', () => {
  let b = fresh(); b = { ...b, combo: 4 };
  const { battle, result } = answer(b, 2, mkCtx());
  assertEq(result.correct, false); assertEq(result.damageTaken, 7);
  assertEq(battle.player.hp, 93); assertEq(battle.combo, 0); assertEq(battle.enemy.hp, 1000);
  assertEq(battle.question, null);
});
test('timeout counts as wrong', () => {
  const { battle, result } = answer(fresh(), null, mkCtx());
  assertEq(result.correct, false); assertEq(battle.player.hp, 93);
});
test('skeleton revives once then dies', () => {
  const ch = CHARACTERS.skeleton;
  let b = fresh({ hp: 5, maxHp: 21, revivesLeft: 1 }, { atk: 7 });
  let r = answer(b, 1, mkCtx({ character: ch }));
  assertEq(r.result.revived, true); assertEq(!!r.result.died, false);
  assertEq(r.battle.player.hp, 11); assertEq(r.battle.player.revivesLeft, 0);
  b = withQ({ ...r.battle, player: { ...r.battle.player, hp: 5 } });
  r = answer(b, 1, mkCtx({ character: ch }));
  assertEq(r.result.died, true); assertEq(!!r.result.revived, false); assertEq(r.battle.player.hp, 0);
});
test('skeleton combo is stronger', () => {
  const ch = CHARACTERS.skeleton;
  const { result } = answer({ ...fresh(), combo: 4 }, 0, mkCtx({ character: ch }));
  assertEq(result.damageDealt, 20); // 1+4*.25=2.0
});
test('robot wrong-note bonus doubles', () => {
  const ch = CHARACTERS.robot;
  const { result } = answer(fresh(), 0, mkCtx({ character: ch, isWrongNote: true }));
  assertEq(result.damageDealt, 20); assertEq(result.expMul, 2);
  const n = answer(fresh(), 0, mkCtx({ character: ch, isWrongNote: false }));
  assertEq(n.result.damageDealt, 10); assertEq(n.result.expMul, 1);
  const w = answer(fresh(), 1, mkCtx({ character: ch, isWrongNote: true }));
  assertEq(w.result.expMul, 1);
});
test('reading_blade doubles reading only', () => {
  const owned = [getItem('reading_blade')];
  const r1 = answer(fresh(), 0, mkCtx({ ownedItems: owned, item: { ...q, type: 'reading' } }));
  assertEq(r1.result.damageDealt, 20);
  const r2 = answer(fresh(), 0, mkCtx({ ownedItems: owned, item: { ...q, type: 'kanji_on' } }));
  assertEq(r2.result.damageDealt, 20);
  const r3 = answer(fresh(), 0, mkCtx({ ownedItems: owned, item: { ...q, type: 'kana' } }));
  assertEq(r3.result.damageDealt, 10);
});
test('combo_gauntlet adds per combo', () => {
  const owned = [getItem('combo_gauntlet')];
  const { result } = answer({ ...fresh(), combo: 4 }, 0, mkCtx({ ownedItems: owned }));
  assertEq(result.damageDealt, Math.round(10 * 1.4 * 1.2));
  assertEq(answer(fresh(), 0, mkCtx({ ownedItems: owned })).result.damageDealt, 10);
});
test('half_strike damages on wrong', () => {
  const owned = [getItem('half_strike')];
  const { battle, result } = answer(fresh(), 3, mkCtx({ ownedItems: owned }));
  assertEq(battle.enemy.hp, 995); assertEq(result.damageDealt, 5); assertEq(battle.player.hp, 93);
  const low = answer(fresh({ atk: 1 }), 3, mkCtx({ ownedItems: owned }));
  assertEq(low.battle.enemy.hp, 999);
});
test('half_strike kill: enemy dies first, player takes nothing', () => {
  const owned = [getItem('half_strike')];
  const { battle, result } = answer(fresh({ hp: 3, atk: 10 }, { hp: 4 }), 3, mkCtx({ ownedItems: owned }));
  assertEq(result.killed, true); assertEq(battle.enemy.hp, 0);
  assertEq(battle.player.hp, 3); assertEq(result.damageTaken, 0); assertEq(!!result.died, false);
});
test('yoji_execute kills', () => {
  const owned = [getItem('yoji_execute')];
  const y = answer(fresh({}, { hp: 500, boss: true }), 0, mkCtx({ ownedItems: owned, item: { ...q, type: 'yoji' } }));
  assertEq(y.result.killed, true); assertEq(y.battle.enemy.hp, 0);
  const n = answer(fresh(), 0, mkCtx({ ownedItems: owned, item: { ...q, type: 'reading' } }));
  assertEq(n.result.killed, false); assertEq(n.battle.enemy.hp, 990);
  const w = answer(fresh(), 1, mkCtx({ ownedItems: owned, item: { ...q, type: 'yoji' } }));
  assertEq(w.battle.enemy.hp, 1000);
});
test('killed on normal kill', () => {
  const { battle, result } = answer(fresh({}, { hp: 8 }), 0, mkCtx());
  assertEq(result.killed, true); assertEq(battle.enemy.hp, 0);
});
test('answer never mutates input', () => {
  const b = deepFreeze(fresh());
  const owned = deepFreeze([getItem('half_strike')].map(i => ({ ...i })));
  answer(b, 0, mkCtx({ ownedItems: owned }));
  answer(b, 1, mkCtx({ ownedItems: owned }));
  answer(b, null, mkCtx());
  assertEq(b.combo, 0);
});
test('eraser removes two wrong choices', () => {
  const b = fresh();
  const r = useTool(b, 'eraser', makeRng(1));
  assertEq(r.question.choices.filter(c => c === null).length, 2);
  assertEq(r.question.choices[0], 'A'); assertEq(r.question.answerIndex, 0);
  assertEq(b.question.choices, ['A', 'B', 'C', 'D']);
  assertEq(useTool(startBattle(mkPlayer(), mkEnemy()), 'eraser', makeRng(1)).question, null);
});
test('skip_scroll clears question only', () => {
  const b = { ...fresh(), combo: 3 };
  const r = useTool(b, 'skip_scroll', makeRng(1));
  assertEq(r.question, null); assertEq(r.combo, 3);
  assertEq(r.player.hp, 100); assertEq(r.enemy.hp, 1000);
});
test('potion heals 40% capped', () => {
  const r = useTool(fresh({ hp: 20 }), 'potion', makeRng(1));
  assertEq(r.player.hp, 60);
  assertEq(useTool(fresh({ hp: 90 }), 'potion', makeRng(1)).player.hp, 100);
});
test('useHint removes one wrong choice and spends hint', () => {
  const r = useHint(fresh());
  assertEq(r.question.choices.filter(c => c === null).length, 1);
  assertEq(r.player.hintsLeft, 0);
  assertEq(useHint(r), r);
  const none = fresh({ hintsLeft: 0 });
  assertEq(useHint(none).question.choices, ['A', 'B', 'C', 'D']);
});
test('makeEnemy scales and bosses', () => {
  const r = makeRng(2);
  const e = makeEnemy(1, 2, r);
  assertEq(e.hp, B.enemyHp(1, 2)); assertEq(e.maxHp, e.hp); assertEq(e.atk, B.enemyAtk(1, 2));
  assertEq(e.boss, false); assert(e.name && e.emoji);
  const bo = makeEnemy(3, B.floorsPerZone, r);
  assertEq(bo.boss, true); assertEq(bo.hp, B.enemyHp(3, 5));
  for (let z = 0; z < 8; z++) assert(makeEnemy(z, 1, r).name);
});
test('useHint with rng varies the removed choice, never the answer', () => {
  const removed = new Set();
  for (let s = 1; s <= 40; s++) {
    const r = useHint(fresh(), makeRng(s));
    const idx = r.question.choices.findIndex(c => c === null);
    assert(idx > 0, 'answer kept');
    assertEq(r.question.choices.filter(c => c === null).length, 1);
    removed.add(idx);
  }
  assert(removed.size > 1, 'varies');
  assertEq(useHint(fresh()).question.choices, [ 'A', null, 'C', 'D' ]);
});

// ---- armor / reflect / combo cap (Task 1) ----
const hk = (hooks) => ({ id: 'x', kind: 'armor', hooks });
test('armor is a percentage, so its value is the same in every zone; flat hooks still work, min 0', () => {
  let r = answer(fresh({}, { atk: 20 }), 1, mkCtx({ ownedItems: [getItem('chain_armor')] }));
  assertEq(r.result.damageTaken, 17); assertEq(r.battle.player.hp, 83);
  assertEq(answer(fresh({}, { atk: 6 }), 1, mkCtx({ ownedItems: [getItem('chain_armor')] })).result.damageTaken, 5, 'zone-0 hit not erased');
  assertEq(answer(fresh({}, { atk: 25 }), 1, mkCtx({ ownedItems: [getItem('leather_armor')] })).result.damageTaken, 23);
  r = answer(fresh({}, { atk: 3 }), 1, mkCtx({ ownedItems: [hk({ damageTakenFlat: () => 4 })] }));
  assertEq(r.result.damageTaken, 0); assertEq(r.battle.player.hp, 100);
});
test('armor multiplier and flat-then-mul order', () => {
  assertEq(answer(fresh({}, { atk: 10 }), 1, mkCtx({ ownedItems: [getItem('mithril_armor')] })).result.damageTaken, 8);
  assertEq(answer(fresh({}, { atk: 7 }), 1, mkCtx({ ownedItems: [getItem('dragon_scale')] })).result.damageTaken, 5);
  const both = [hk({ damageTakenFlat: () => 2 }), hk({ damageTakenMul: () => 0.5 }), hk({ damageTakenMul: () => 0.5 })];
  assertEq(answer(fresh({}, { atk: 14 }), 1, mkCtx({ ownedItems: both })).result.damageTaken, 3);
});
test('guardian robe halves timeout damage only', () => {
  const owned = [getItem('guardian_robe')];
  assertEq(answer(fresh({}, { atk: 10 }), null, mkCtx({ ownedItems: owned })).result.damageTaken, 5);
  assertEq(answer(fresh({}, { atk: 10 }), 1, mkCtx({ ownedItems: owned })).result.damageTaken, 10);
});
test('reflect returns a fraction of damage taken', () => {
  const r = answer(fresh({}, { atk: 10 }), 1, mkCtx({ ownedItems: [getItem('spike_plate')] }));
  assertEq(r.result.damageTaken, 10); assertEq(r.battle.enemy.hp, 997); assertEq(r.result.reflected, 3);
  const k = answer(fresh({}, { atk: 10, hp: 2 }), 1, mkCtx({ ownedItems: [getItem('spike_plate')] }));
  assertEq(k.result.killed, true); assertEq(k.result.died, false); assertEq(k.battle.enemy.hp, 0);
  const z = answer(fresh({}, { atk: 3 }), 1, mkCtx({ ownedItems: [hk({ damageTakenFlat: () => 4 }), getItem('spike_plate')] }));
  assertEq(z.battle.enemy.hp, 1000, 'no damage taken -> nothing reflected');
  const d = answer(fresh({ hp: 5 }, { atk: 10, hp: 2 }), 1, mkCtx({ ownedItems: [getItem('spike_plate')] }));
  assertEq(d.result.died, true); assertEq(d.result.killed, false, 'a dead player reflects nothing');
});
test('combo charm raises the combo cap', () => {
  let b = fresh();
  let last = 0;
  for (let i = 0; i < 20; i++) { const r = answer(b, 0, mkCtx({ ownedItems: [getItem('combo_charm')] })); last = r.result.damageDealt; b = withQ(r.battle); }
  assertEq(last, 25);
  assertEq(comboCapOf(CHARACTERS.adventurer, [getItem('combo_charm')]), 2.5);
});

// ---------- new characters (mage / rogue / archer) ----------
const kanjiQ = { id: 'k1', type: 'kanji_on', answer: 'A' };
test('characters: mage/rogue/archer exist with their fields; old ones get neutral defaults', () => {
  const { mage, rogue, archer, adventurer } = CHARACTERS;
  assertEq([mage.name, rogue.name, archer.name], ['마법사', '도적', '궁수']);
  assertEq(mage.hpMul, 0.8); assertEq(mage.barriersPerZone, 1);
  for (const t of ['writing', 'kanji_on', 'kanji_kun', 'yoji']) assertEq(mage.typeMul[t], 1.3, t);
  assertEq(mage.typeMul.reading, undefined);
  assertEq([rogue.hpMul, rogue.goldMul, rogue.priceMul, rogue.dodgesPerZone], [0.85, 1.25, 0.9, 1]);
  assertEq(CHARACTERS.skeleton.hpMul, 0.75);
  assertEq([archer.firstStrikeMul, archer.timeMul], [2, 1.2]);
  assertEq([adventurer.priceMul, adventurer.barriersPerZone, adventurer.dodgesPerZone, adventurer.firstStrikeMul], [1, 0, 0, 1]);
  assertEq(adventurer.typeMul, {});
  assertEq(Object.keys(CHARACTERS).length, 8);
});
test('mage: kanji-type correct answers deal x1.3, other types x1, wrong (erased) hits not boosted', () => {
  const mage = CHARACTERS.mage;
  assertEq(answer(fresh(), 0, mkCtx({ character: mage, item: kanjiQ })).result.damageDealt, 13);
  for (const type of ['writing', 'kanji_kun', 'yoji']) {
    assertEq(answer(fresh(), 0, mkCtx({ character: mage, item: { ...kanjiQ, type } })).result.damageDealt, 13, type);
  }
  assertEq(answer(fresh(), 0, mkCtx({ character: mage, item: q })).result.damageDealt, 10, 'reading');
  assertEq(answer(fresh(), 0, mkCtx({ item: kanjiQ })).result.damageDealt, 10, 'adventurer unaffected');
  const er = answer({ ...fresh(), powerFx: { erased: true } }, 1, mkCtx({ character: mage, item: kanjiQ }));
  assertEq(er.result.damageDealt, 10, 'erased wrong hit is not a correct answer');
});
test('mage: a barrier charge (player.barriersLeft) negates one hit and is spent; it carries across battles', () => {
  const ctx = mkCtx({ character: CHARACTERS.mage });
  const r1 = answer(fresh({ barriersLeft: 1 }), 1, ctx);
  assertEq(r1.result.damageTaken, 0); assertEq(r1.result.barrier, true); assertEq(r1.battle.player.hp, 100);
  assertEq(r1.result.reflected, 0); assertEq(r1.battle.player.barriersLeft, 0);
  const r2 = answer(withQ(r1.battle), null, ctx);
  assertEq(r2.result.damageTaken, 7); assertEq(r2.result.barrier, false); assertEq(r2.battle.player.hp, 93);
  // A correct answer first does not spend it.
  const c = answer(fresh({ barriersLeft: 1 }), 0, ctx);
  assertEq(answer(withQ(c.battle), 1, ctx).result.barrier, true);
  // A new battle does not refill it (run.js refills per zone).
  const nb = withQ(startBattle(r2.battle.player, mkEnemy()));
  assertEq(answer(nb, 1, ctx).result.damageTaken, 7);
  // Two charges block two hits.
  const t1 = answer(fresh({ barriersLeft: 2 }), 1, ctx);
  assertEq(answer(withQ(t1.battle), 1, ctx).result.barrier, true);
  // Others have none.
  assertEq(answer(fresh(), 1, mkCtx()).result.damageTaken, 7);
});
test('mage barrier: void_moment evasion does not spend it; enemy killed first takes priority', () => {
  const ctx = mkCtx({ character: CHARACTERS.mage });
  const ev = answer({ ...fresh({ barriersLeft: 1 }), powerFx: { erased: true } }, 1, ctx);
  assertEq(ev.result.evaded, true); assertEq(ev.result.barrier, false);
  assertEq(answer(withQ(ev.battle), 1, ctx).result.barrier, true, 'still available');
  // erased hit kills the enemy on a wrong answer: no enemy attack, barrier untouched.
  const kill = answer({ ...fresh({ barriersLeft: 1 }, { hp: 5 }), powerFx: { erased: true } }, 1, ctx);
  assertEq(kill.result.killed, true); assertEq(kill.result.barrier, false); assertEq(kill.battle.player.barriersLeft, 1);
});
test('mage barrier saves from a lethal hit (no revive/oath spent)', () => {
  const r = answer(fresh({ hp: 3, barriersLeft: 1 }), 1, mkCtx({ character: CHARACTERS.mage }));
  assertEq(r.result.died, false); assertEq(r.battle.player.hp, 3); assertEq(r.result.powersUsed, []);
});
test('rogue: a dodge charge (player.dodgesLeft) makes one wrong/timeout miss; the next hurts; no refill per battle', () => {
  const ctx = mkCtx({ character: CHARACTERS.rogue });
  const r1 = answer(fresh({ dodgesLeft: 1 }), null, ctx);
  assertEq(r1.result.dodged, true); assertEq(r1.result.damageTaken, 0); assertEq(r1.battle.player.hp, 100);
  assertEq(r1.battle.combo, 0, 'combo still lost'); assertEq(r1.battle.player.dodgesLeft, 0);
  const r2 = answer(withQ(r1.battle), 2, ctx);
  assertEq(r2.result.dodged, false); assertEq(r2.result.damageTaken, 7);
  assertEq(answer(withQ(startBattle(r2.battle.player, mkEnemy())), 1, ctx).result.dodged, false, 'new battle: still spent');
  assertEq(answer(fresh(), 1, mkCtx()).result.dodged, false);
});
test('rogue dodge is only spent when the hit would deal damage (like the mage barrier)', () => {
  const ctx = mkCtx({ character: CHARACTERS.rogue, ownedItems: [hk({ damageTakenFlat: () => 4 })] });
  const r1 = answer(fresh({ dodgesLeft: 1 }, { atk: 3 }), 1, ctx); // 3 - 4 -> 0 damage
  assertEq(r1.result.dodged, false); assertEq(r1.result.damageTaken, 0); assertEq(r1.battle.player.dodgesLeft, 1);
  const r2 = answer(withQ({ ...r1.battle, enemy: { ...r1.battle.enemy, atk: 11 } }), 1, ctx);
  assertEq(r2.result.dodged, true, 'still available for the first real hit'); assertEq(r2.battle.player.hp, 100);
});
test('archer: first question of a battle x2 only if correct; later questions normal', () => {
  const ctx = mkCtx({ character: CHARACTERS.archer });
  const r1 = answer(fresh(), 0, ctx);
  assertEq(r1.result.damageDealt, 20); assertEq(r1.result.firstStrike, true);
  const r2 = answer(withQ(r1.battle), 0, ctx);
  assertEq(r2.result.damageDealt, 11, 'combo 1, no first strike'); assertEq(r2.result.firstStrike, false);
  // Wrong first answer uses up the first question.
  const w = answer(fresh(), 1, ctx);
  assertEq(w.result.firstStrike, false);
  assertEq(answer(withQ(w.battle), 0, ctx).result.damageDealt, 10);
  // New battle -> first strike again; other characters never.
  assertEq(answer(withQ(startBattle(mkPlayer(), mkEnemy())), 0, ctx).result.damageDealt, 20);
  assertEq(answer(fresh(), 0, mkCtx()).result.damageDealt, 10);
});
test('character effects are pure (frozen battle input)', () => {
  for (const id of ['mage', 'rogue', 'archer']) {
    const b = deepFreeze(fresh());
    answer(b, 0, mkCtx({ character: CHARACTERS[id], item: kanjiQ }));
    answer(b, 1, mkCtx({ character: CHARACTERS[id] }));
  }
});
test('monsters: new normal monsters and bosses are in their tiers (old ones kept)', () => {
  const names = (pool) => pool.map(([n]) => n);
  for (const [t, ns] of [[0, ['달팽이', '두더지', '슬라임']], [1, ['나무 정령', '미믹 상자', '고블린']], [2, ['해골 기사', '하피', '골렘']]]) {
    for (const n of ns) assert(names(MONSTERS[t]).includes(n), `${n} in tier ${t}`);
  }
  assert(names(BOSSES[0]).includes('거대 달팽이 여왕') && names(BOSSES[0]).includes('킹 슬라임'));
  assert(names(BOSSES[2]).includes('용암 마인') && names(BOSSES[2]).includes('마왕'));
  assertEq(MONSTERS.flat().length, 30); assertEq(BOSSES.flat().length, 11);
});
test('monsters: the 12 mythic monsters and 3 bosses sit in their tiers with an emoji fallback', () => {
  const names = (pool) => pool.map(([n]) => n);
  const want = [[0, ['반딧불 도깨비불', '이끼 거북', '젤리 문어', '가시 고슴도치']], [1, ['늑대인간', '오크 전사', '사티로스', '가고일']],
    [2, ['리치', '키메라', '그림자 암살자', '수정 골렘']]];
  for (const [t, ns] of want) for (const n of ns) assert(names(MONSTERS[t]).includes(n), `${n} in tier ${t}`);
  assert(names(BOSSES[1]).includes('미노타우로스') && names(BOSSES[1]).includes('사이클롭스'), 'tier 1 bosses');
  assert(names(BOSSES[2]).includes('머리 셋 히드라'), 'hydra tier 2');
  for (const [n, e] of [...MONSTERS.flat(), ...BOSSES.flat()]) assert(typeof e === 'string' && e.length > 0, `${n} emoji`);
  const all = [...MONSTERS.flat(), ...BOSSES.flat()].map(([n]) => n);
  assertEq(new Set(all).size, all.length, 'names unique');
});
test('power logs use the renamed powers', () => {
  const sw = answer({ ...fresh(), powerFx: { hush: true } }, 0, mkCtx());
  assert(sw.battle.log.some(l => l.startsWith('영겁의 정적')), sw.battle.log.join('|'));
  const er = answer({ ...fresh(), powerFx: { erased: true } }, 1, mkCtx());
  assert(er.battle.log.some(l => l.startsWith('공백의 순간')), er.battle.log.join('|'));
});
