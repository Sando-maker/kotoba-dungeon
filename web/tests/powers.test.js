import { test, assert, assertEq } from './harness.js';
import { makeRng } from '../js/rng.js';
import { B } from '../js/balance.js';
import { CHARACTERS } from '../js/characters.js';
import { defaultMeta } from '../js/meta.js';
import { ITEMS, getItem, rollRewards } from '../js/items.js';
import { POWERS, powerUsesLeft } from '../js/powers.js';
import { startBattle, setQuestion, answer } from '../js/combat.js';
import { newRun, startFloor, onAnswered, afterBattle, chooseReward, migrateRun, addItem, ownedItems, killGold, activatePower } from '../js/run.js';
import { spin, evaluate, expectedRtp, pickPowerId, PAYOUTS } from '../js/slots.js';

const mkPlayer = (o = {}) => ({ hp: 100, maxHp: 100, atk: 10, revivesLeft: 0, hintsLeft: 1, ...o });
const mkEnemy = (o = {}) => ({ name: '슬라임', emoji: '🟢', hp: 1000, maxHp: 1000, atk: 7, boss: false, ...o });
const q = { id: 'q1', type: 'reading', answer: 'A' };
const P = (...ids) => ids.map(getItem);
const mkCtx = (o = {}) => ({ item: q, isWrongNote: false, character: CHARACTERS.adventurer, ownedItems: [], powerUses: {}, ...o });
const withQ = (b) => setQuestion(b, 'q1', { choices: ['A', 'B', 'C', 'D'], answerIndex: 0 });
const fresh = (p, e, extra = {}) => withQ({ ...startBattle(mkPlayer(p), mkEnemy(e)), ...extra });

// A run on `floor` in a live battle with a 4-choice question, owning `powers`.
function battleRun(powers = [], { floor = 1, seed = 3 } = {}) {
  let r = newRun('adventurer', 0, defaultMeta(), seed);
  r = { ...r, floor };
  for (const id of powers) r = addItem(r, id);
  r = startFloor(r);
  return { ...r, battle: withQ(r.battle) };
}
const runAnswer = (run, idx) => {
  const res = answer(run.battle, idx, mkCtx({ ownedItems: ownedItems(run), powerUses: run.powerUses }));
  return { res, run: onAnswered(run, res, q) };
};

// ---------- catalog ----------
test('powers: 10 original powers with fixed ids, kind/rarity/uses shape, in ITEMS', () => {
  const want = {
    still_world: ['영겁의 정적', true, 'battle', 1], erased_seconds: ['공백의 순간', true, 'battle', 1],
    rewind_hand: ['되감는 시계바늘', false, 'run', 1], golden_guardian: ['황금 정령', false, null, null],
    thousand_fists: ['천 개의 주먹', false, null, null], clear_sight: ['투시의 눈', true, 'battle', 1],
    mirror_knight: ['거울 기사', false, null, null], fuse_spirit: ['시한폭탄 정령', false, null, null],
    fixed_fate: ['운명 고정', true, 'run', 1], undying_oath: ['불사의 맹세', false, 'battle', 1],
  };
  assertEq(POWERS.length, 10);
  for (const p of POWERS) {
    const w = want[p.id];
    assert(w, 'unexpected ' + p.id);
    assertEq([p.name, p.active, p.usesPer, p.uses], w, p.id);
    assertEq(p.kind, 'power'); assertEq(p.rarity, 'legendary');
    assert(typeof p.desc === 'string' && p.desc.length > 5, p.id + ' desc');
    assertEq(getItem(p.id), p, 'registered ' + p.id);
    assert(ITEMS.includes(p));
  }
  assertEq(JSON.parse(JSON.stringify(POWERS.map(p => p.id))).length, 10);
});
test('powerUsesLeft: limited vs unlimited', () => {
  assertEq(powerUsesLeft('still_world', {}), 1);
  assertEq(powerUsesLeft('still_world', { still_world: 1 }), 0);
  assertEq(powerUsesLeft('golden_guardian', { golden_guardian: 5 }), Infinity);
  assertEq(powerUsesLeft('nope', {}), 0);
});

// ---------- activation rules ----------
test('activatePower rejects (identity): not owned, passive, outside battle, no question, no uses', () => {
  const r = battleRun(['still_world', 'mirror_knight']);
  assert(activatePower(r, 'clear_sight') === r, 'not owned');
  assert(activatePower(r, 'mirror_knight') === r, 'passive');
  assert(activatePower(r, 'nope') === r, 'unknown');
  const noQ = { ...r, battle: { ...r.battle, question: null } };
  assert(activatePower(noQ, 'still_world') === noQ, 'no question');
  const reward = { ...r, status: 'reward' };
  assert(activatePower(reward, 'still_world') === reward, 'not battle status');
  const noBattle = { ...r, battle: null };
  assert(activatePower(noBattle, 'still_world') === noBattle, 'no battle');
  const used = activatePower(r, 'still_world');
  assert(used !== r);
  assertEq(used.powerUses.still_world, 1);
  assert(activatePower(used, 'still_world') === used, 'no uses left');
});
test('battle-scoped uses reset on startFloor, run-scoped persist', () => {
  let r = battleRun(['still_world', 'fixed_fate']);
  r = { ...r, powerUses: { still_world: 1, undying_oath: 1, rewind_hand: 1, fixed_fate: 1, clear_sight: 1, erased_seconds: 1 } };
  const n = startFloor(r);
  assertEq(n.powerUses, { rewind_hand: 1, fixed_fate: 1 });
  assertEq(n.battle.powerFx, {}); assertEq(n.battle.bombs, 0); assertEq(n.battle.startHp, n.player.hp);
});

// ---------- 1 still_world ----------
test('still_world: freezes timer flag, next correct hits twice (2nd with its own combo), consumed once', () => {
  let r = activatePower(battleRun(['still_world']), 'still_world');
  assertEq(r.battle.powerFx, { stillWorld: true, noTimer: true });
  const before = r.battle.enemy.hp;
  const atk = r.battle.player.atk;
  const { res, run } = runAnswer(r, 0);
  const h1 = Math.round(atk * 1), h2 = Math.round(atk * 1.1);
  assertEq(res.result.hits, [h1, h2]); assertEq(res.result.damageDealt, Math.min(before, h1 + h2));
  assertEq(res.battle.combo, 2); assertEq(res.battle.powerFx, {});
  // next correct: single hit
  const again = runAnswer({ ...run, battle: withQ(run.battle) }, 0);
  assertEq(again.res.result.hits.length, 1);
});
test('still_world: a wrong/timeout answer consumes it without a double attack', () => {
  const b = fresh({}, {}, { powerFx: { stillWorld: true, noTimer: true } });
  const w = answer(b, null, mkCtx({ ownedItems: P('still_world') }));
  assertEq(w.result.damageDealt, 0); assertEq(w.result.damageTaken, 7); assertEq(w.battle.powerFx, {});
  const c = answer(withQ(w.battle), 0, mkCtx({ ownedItems: P('still_world') }));
  assertEq(c.result.damageDealt, 10); assertEq(c.result.hits, [10]);
});

// ---------- 2 erased_seconds ----------
test('erased_seconds: wrong answer still attacks, enemy attack evaded, combo kept; consumed', () => {
  const r = activatePower(battleRun(['erased_seconds']), 'erased_seconds');
  assertEq(r.battle.powerFx, { erased: true });
  const b = { ...r.battle, combo: 3, player: mkPlayer(), enemy: mkEnemy() };
  const w = answer(b, 2, mkCtx({ ownedItems: P('erased_seconds') }));
  assertEq(w.result.correct, false); assertEq(w.result.damageDealt, 13); assertEq(w.result.damageTaken, 0);
  assertEq(w.result.evaded, true); assertEq(w.battle.player.hp, 100); assertEq(w.battle.combo, 3);
  assertEq(w.battle.powerFx, {});
  const t = answer(fresh({}, {}, { powerFx: { erased: true } }), null, mkCtx({ ownedItems: P('erased_seconds') }));
  assertEq(t.result.damageDealt, 10); assertEq(t.result.damageTaken, 0);
  const next = answer(withQ(w.battle), 2, mkCtx({ ownedItems: P('erased_seconds') }));
  assertEq(next.result.damageTaken, 7); assertEq(next.result.damageDealt, 0);
  const c = answer(fresh({}, {}, { powerFx: { erased: true } }), 0, mkCtx());
  assertEq(c.result.correct, true); assertEq(c.battle.combo, 1); assertEq(c.result.damageDealt, 10);
});

// ---------- 3 rewind_hand ----------
test('rewind_hand: on death restores battle-start hp once per run (after revives)', () => {
  const b = fresh({ hp: 5 }, {}, { startHp: 80 });
  const own = P('rewind_hand');
  const r = answer(b, 1, mkCtx({ ownedItems: own }));
  assertEq(r.result.rewound, true); assertEq(r.result.died, false); assertEq(r.battle.player.hp, 80);
  assertEq(r.result.powersUsed, ['rewind_hand']);
  const d = answer(b, 1, mkCtx({ ownedItems: own, powerUses: { rewind_hand: 1 } }));
  assertEq(d.result.died, true); assertEq(!!d.result.rewound, false);
  // revive first
  const rv = answer(fresh({ hp: 5, revivesLeft: 1 }, {}, { startHp: 80 }), 1, mkCtx({ ownedItems: own }));
  assertEq(rv.result.revived, true); assertEq(!!rv.result.rewound, false); assertEq(rv.result.powersUsed, []);
});
test('rewind_hand via run: powerUses persists across floors', () => {
  let r = battleRun(['rewind_hand']);
  r = { ...r, battle: { ...r.battle, player: { ...r.battle.player, hp: 1 } } };
  const { run } = runAnswer(r, 1);
  assertEq(run.status, 'battle'); assertEq(run.powerUses.rewind_hand, 1);
  assertEq(run.player.hp, r.battle.startHp);
  assertEq(startFloor(run).powerUses.rewind_hand, 1);
});

// ---------- 4 golden_guardian ----------
test('golden_guardian: gold x2 and slot pair payout x1.5 (rtp table unchanged)', () => {
  const base = battleRun([]);
  const gg = battleRun(['golden_guardian']);
  assertEq(killGold(gg), Math.round(killGold(base) * 2));
  assertEq(evaluate(['cherry', 'cherry', 'bell'], 1.5), { kind: 'pair', mul: PAYOUTS.pair.cherry * 1.5 });
  assertEq(evaluate(['seven', 'seven', 'seven'], 1.5).mul, 20);
  const rtp = expectedRtp();
  assert(rtp >= 0.85 && rtp <= 0.92, 'base rtp');
  // a real spin on a pair seed
  let m = newRun('adventurer', 0, defaultMeta(), 1);
  m = chooseReward(afterBattle(startFloor({ ...m, floor: 3 }), true), null);
  m = { ...m, gold: 100 };
  let seed = 0;
  for (let s = 1; s < 5000; s++) { const t = spin({ ...m, rngState: s }, 0.5); if (evaluate(t.merchant.lastSpin.reels).kind === 'pair') { seed = s; break; } }
  assert(seed, 'pair seed');
  const plain = spin({ ...m, rngState: seed }, 0.5);
  const lucky = spin({ ...addItem(m, 'golden_guardian'), rngState: seed }, 0.5);
  const mul = evaluate(plain.merchant.lastSpin.reels).mul;
  assertEq(plain.merchant.lastSpin.payout, Math.floor(50 * mul));
  assertEq(lucky.merchant.lastSpin.payout, Math.floor(50 * mul * 1.5));
});

// ---------- 5 thousand_fists ----------
test('thousand_fists: floor(comboAfter/5) extra hits of 30% each', () => {
  const own = P('thousand_fists');
  const r = answer({ ...fresh(), combo: 9 }, 0, mkCtx({ ownedItems: own }));
  assertEq(r.battle.combo, 10); assertEq(r.result.extraHits, 2);
  assertEq(r.result.damageDealt, 19 + 2 * 6);
  const s = answer({ ...fresh(), combo: 3 }, 0, mkCtx({ ownedItems: own }));
  assertEq(s.result.extraHits, 0); assertEq(s.result.damageDealt, 13);
  const w = answer({ ...fresh(), combo: 9 }, 1, mkCtx({ ownedItems: own }));
  assertEq(w.result.extraHits, 0);
  const none = answer({ ...fresh(), combo: 9 }, 0, mkCtx());
  assertEq(none.result.damageDealt, 19);
});

// ---------- 6 clear_sight ----------
test('clear_sight: removes 2 wrong choices now and flags noTimer; consumed by the answer', () => {
  const r = activatePower(battleRun(['clear_sight']), 'clear_sight');
  const qq = r.battle.question;
  assertEq(qq.choices.filter(c => c === null).length, 2);
  assert(qq.choices[qq.answerIndex] !== null, 'answer kept');
  assertEq(r.battle.powerFx, { noTimer: true });
  assertEq(r.powerUses.clear_sight, 1);
  const { res } = runAnswer(r, qq.answerIndex);
  assertEq(res.battle.powerFx, {});
});

// ---------- 7 mirror_knight ----------
test('mirror_knight: reflect 50%, total reflect capped at 100%, float-safe floor', () => {
  const r = answer(fresh({}, { atk: 7 }), 1, mkCtx({ ownedItems: P('mirror_knight') }));
  assertEq(r.result.reflected, 3);
  const both = answer(fresh({}, { atk: 10 }), 1, mkCtx({ ownedItems: P('mirror_knight', 'spike_plate') }));
  assertEq(both.result.reflected, 8);
  const big = { id: 'big', hooks: { reflect: () => 0.9 } };
  const cap = answer(fresh({}, { atk: 10 }), 1, mkCtx({ ownedItems: [...P('mirror_knight'), big] }));
  assertEq(cap.result.reflected, 10);
  const f = { id: 'f', hooks: { reflect: () => 0.57 } };
  const fl = answer(fresh({ hp: 1000, maxHp: 1000 }, { atk: 100 }), 1, mkCtx({ ownedItems: [f] }));
  assertEq(fl.result.reflected, 57);
});

// ---------- 8 fuse_spirit ----------
test('fuse_spirit: wrong plants bombs (max 3), next correct explodes atk x3 each', () => {
  const own = P('fuse_spirit');
  let b = fresh();
  for (let i = 0; i < 4; i++) b = withQ(answer(b, 1, mkCtx({ ownedItems: own })).battle);
  assertEq(b.bombs, 3);
  const r = answer(b, 0, mkCtx({ ownedItems: own }));
  assertEq(r.result.bombDamage, 90); assertEq(r.result.damageDealt, 100); assertEq(r.battle.bombs, 0);
  const plain = answer(withQ(answer(fresh(), 1, mkCtx()).battle), 0, mkCtx());
  assertEq(plain.battle.bombs || 0, 0); assertEq(plain.result.damageDealt, 10);
});

// ---------- 9 fixed_fate ----------
test('fixed_fate: normal enemy killed through the normal kill flow (gold, rewards)', () => {
  const r = battleRun(['fixed_fate']);
  const k = activatePower(r, 'fixed_fate');
  assertEq(k.status, 'reward'); assertEq(k.gold, r.gold + killGold(r));
  assertEq(k.pendingRewards.length, 3); assertEq(k.powerUses.fixed_fate, 1);
  assertEq(k.lastPower.id, 'fixed_fate'); assertEq(k.lastPower.killed, true);
  assertEq(k.battle.enemy.hp, 0);
  assertEq(k.expGained, r.expGained + B.expPerCorrect(r.zone), 'kill EXP like one correct answer');
  assertEq(k.level * 1000 + k.exp, r.level * 1000 + r.exp + B.expPerCorrect(r.zone), 'no level-up at this exp');
  assertEq(k.wrongThisRun, r.wrongThisRun, 'nothing recorded as wrong');
  // a boss hit that does not kill grants nothing
  const boss = battleRun(['fixed_fate'], { floor: B.floorsPerZone });
  assertEq(activatePower(boss, 'fixed_fate').expGained, boss.expGained);
  // run-scoped: still spent on the next floor
  const next = startFloor(chooseReward(k, null));
  assert(activatePower({ ...next, battle: withQ(next.battle) }, 'fixed_fate').powerUses.fixed_fate === 1);
  assertEq(activatePower({ ...next, battle: withQ(next.battle) }, 'fixed_fate').status, 'battle');
});
test('fixed_fate: boss loses 50% of max hp (dies only if that is enough)', () => {
  const r = battleRun(['fixed_fate'], { floor: B.floorsPerZone });
  assert(r.battle.enemy.boss);
  const max = r.battle.enemy.maxHp;
  const h = activatePower(r, 'fixed_fate');
  assertEq(h.status, 'battle'); assertEq(h.battle.enemy.hp, max - Math.round(max * 0.5));
  assertEq(h.lastPower, { id: 'fixed_fate', damage: Math.round(max * 0.5), killed: false });
  const low = { ...r, battle: { ...r.battle, enemy: { ...r.battle.enemy, hp: 3 } } };
  const k = activatePower(low, 'fixed_fate');
  assertEq(k.status, 'reward'); assert(k.zonesClearedThisRun.includes(0));
});

// ---------- 10 undying_oath ----------
test('undying_oath: once per battle hp stays at 1, before revive and rewind', () => {
  const own = P('undying_oath', 'rewind_hand');
  const b = fresh({ hp: 5, revivesLeft: 1 }, {}, { startHp: 80 });
  const r = answer(b, 1, mkCtx({ ownedItems: own }));
  assertEq(r.battle.player.hp, 1); assertEq(r.result.endured, true); assertEq(r.battle.player.revivesLeft, 1);
  assertEq(r.result.powersUsed, ['undying_oath']);
  const r2 = answer(withQ(r.battle), 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1 } }));
  assertEq(r2.result.revived, true); assertEq(!!r2.result.rewound, false);
  const r3 = answer(withQ({ ...r2.battle, player: { ...r2.battle.player, hp: 1 } }), 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1 } }));
  assertEq(r3.result.rewound, true); assertEq(r3.battle.player.hp, 80);
  // a non-lethal hit does not spend it
  const ok = answer(fresh({ hp: 50 }), 1, mkCtx({ ownedItems: own }));
  assertEq(ok.result.powersUsed, []);
});
test('undying_oath via run: spent this battle, back on the next floor', () => {
  let r = battleRun(['undying_oath']);
  r = { ...r, battle: { ...r.battle, player: { ...r.battle.player, hp: 1 } } };
  let { run } = runAnswer(r, 1);
  assertEq(run.player.hp, 1); assertEq(run.powerUses.undying_oath, 1);
  const d = runAnswer({ ...run, battle: withQ(run.battle) }, 1).run;
  assertEq(d.status, 'dead');
  assertEq(startFloor(run).powerUses.undying_oath, undefined);
});

// ---------- death/kill ordering ----------
test('enemy dies first: a reflect kill beats nothing, a killing hit never triggers death powers', () => {
  const own = P('undying_oath', 'erased_seconds');
  const b = fresh({ hp: 5 }, { hp: 5 }, { powerFx: { erased: true } });
  const r = answer(b, 1, mkCtx({ ownedItems: own }));
  assertEq(r.result.killed, true); assertEq(r.result.damageTaken, 0); assertEq(r.result.powersUsed, []);
});

// ---------- persistence ----------
test('power state survives JSON + migrateRun; unknown/garbage powerUses dropped', () => {
  const r = activatePower(battleRun(['still_world', 'fuse_spirit']), 'still_world');
  const m = migrateRun(JSON.parse(JSON.stringify(r)));
  assertEq(m.powers, ['still_world', 'fuse_spirit']); assertEq(m.powerUses, { still_world: 1 });
  assertEq(m.battle.powerFx, r.battle.powerFx);
  const bad = migrateRun({ ...r, powerUses: { still_world: 1, nope: 3, fixed_fate: -1, clear_sight: 'x', rewind_hand: 1.5 } });
  assertEq(bad.powerUses, { still_world: 1 });
});
test('migrateRun power cap with real power ids', () => {
  const r = newRun('adventurer', 0, defaultMeta(), 1);
  const m = migrateRun({ ...r, powers: ['still_world', 'nope', 'still_world', 'mirror_knight', 'fixed_fate', 'potion'] });
  assertEq(m.powers, ['still_world', 'mirror_knight']);
  assertEq(migrateRun(m), m);
});
test('addItem: power cap 2 with real powers', () => {
  let r = newRun('adventurer', 0, defaultMeta(), 1);
  for (const id of ['still_world', 'still_world', 'mirror_knight', 'fixed_fate']) r = addItem(r, id);
  assertEq(r.powers, ['still_world', 'mirror_knight']);
});
test('old battle without power fields still answers fine', () => {
  const b = withQ({ player: mkPlayer(), enemy: mkEnemy(), combo: 0, question: null, log: [] });
  const r = answer(b, 0, { item: q, character: CHARACTERS.adventurer, ownedItems: P('thousand_fists', 'fuse_spirit', 'still_world') });
  assertEq(r.result.damageDealt, 10);
});

// ---------- drops ----------
test('rollRewards: each card becomes an unowned power with p=2.5% (boss 5%), none at cap', () => {
  const rng = makeRng(77);
  const count = (boss, owned, n) => {
    let powers = 0, cards = 0;
    for (let i = 0; i < n; i++) {
      const rw = rollRewards(rng, { boss }, owned);
      assertEq(rw.length, 3); assertEq(new Set(rw.map(x => x.id)).size, 3);
      for (const x of rw) { cards++; if (x.kind === 'power') { powers++; assert(!owned.includes(x.id), 'unowned'); } }
    }
    return powers / cards;
  };
  const p = count(false, [], 20000);
  assert(Math.abs(p - 0.025) < 0.004, `normal ${p}`);
  const pb = count(true, ['still_world'], 20000);
  assert(Math.abs(pb - 0.05) < 0.006, `boss ${pb}`);
  assertEq(count(true, ['still_world', 'mirror_knight'], 3000), 0);
});
test('afterBattle: power cards follow the cap (2 powers -> never)', () => {
  let r = battleRun(['still_world', 'mirror_knight'], { floor: 5 });
  for (let s = 1; s < 400; s++) {
    const out = afterBattle({ ...r, rngState: s }, true);
    assert(out.pendingRewards.every(id => getItem(id).kind !== 'power'), 'no power at cap');
  }
  let found = false;
  r = battleRun([], { floor: 5 });
  for (let s = 1; s < 400 && !found; s++) found = afterBattle({ ...r, rngState: s }, true).pendingRewards.some(id => getItem(id).kind === 'power');
  assert(found, 'a power card appears at some seed');
});

// ---------- slots jackpot ----------
function merchantRun(seed = 1, gold = 100) {
  let r = newRun('adventurer', 0, defaultMeta(), seed);
  r = afterBattle(startFloor({ ...r, floor: 3 }), true);
  return { ...chooseReward(r, null), gold };
}
test('slots: guardian triple grants a real unowned power (payout 0); at cap pays gold x30', () => {
  const base = merchantRun(1, 100);
  let seed = 0;
  for (let s = 1; s < 200000; s++) { if (spin({ ...base, rngState: s }, 0.5).merchant.lastSpin.reels.every(x => x === 'guardian')) { seed = s; break; } }
  assert(seed, 'jackpot seed');
  const r = spin({ ...base, powers: ['mirror_knight'], rngState: seed }, 0.5);
  const pw = r.merchant.lastSpin.power;
  assert(pw && getItem(pw).kind === 'power' && pw !== 'mirror_knight', 'real power ' + pw);
  assertEq(r.merchant.lastSpin.payout, 0); assertEq(r.gold, 50);
  assertEq(r.powers, ['mirror_knight', pw]);
  const full = spin({ ...base, powers: ['mirror_knight', 'still_world'], rngState: seed }, 0.5);
  assertEq(full.merchant.lastSpin.power, null); assertEq(full.gold, 1550); assertEq(full.powers, ['mirror_knight', 'still_world']);
});
test('pickPowerId returns real unowned powers', () => {
  const owned = POWERS.slice(0, 9).map(p => p.id);
  for (let s = 1; s < 20; s++) assertEq(pickPowerId(makeRng(s), owned), POWERS[9].id);
  assertEq(pickPowerId(makeRng(1), POWERS.map(p => p.id)), null);
});
