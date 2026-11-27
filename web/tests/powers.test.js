import { test, assert, assertEq } from './harness.js';
import { makeRng } from '../js/rng.js';
import { B } from '../js/balance.js';
import { CHARACTERS } from '../js/characters.js';
import { defaultMeta } from '../js/meta.js';
import { ITEMS, getItem, rollRewards } from '../js/items.js';
import { POWERS, GREEK_POWER_IDS, PANDORA_ODDS, powerUsesLeft, ZEUS_BOLT_MUL, HERMES_FAST_MUL, ARTEMIS_BOSS_MUL, POSEIDON_ATK_MUL,
  BURN_ATK_MUL, MIDAS_GOLD_MUL, MIDAS_PRICE_MUL, PANDORA_BOSS_FRAC } from '../js/powers.js';
import { merchantPrice } from '../js/shop.js';
import { awakenCost, AWAKEN_BASE } from '../js/potential.js';
import { priceOf } from '../js/items.js';
import { answerFrac } from '../js/qtimer.js';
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
test('powers: 20 powers (10 original + 10 Greek) with fixed ids, kind/rarity/uses shape, in ITEMS', () => {
  const want = {
    eternal_hush: ['영겁의 정적', true, 'battle', 1], void_moment: ['공백의 순간', true, 'battle', 1],
    rewind_hand: ['되감는 시계바늘', false, 'run', 1], golden_spirit: ['황금 정령', false, null, null],
    thousand_fists: ['천 개의 주먹', false, null, null], clear_sight: ['투시의 눈', true, 'battle', 1],
    mirror_knight: ['거울 기사', false, null, null], fuse_spirit: ['시한폭탄 정령', false, null, null],
    fixed_fate: ['운명 고정', true, 'run', 1], undying_oath: ['불사의 맹세', false, 'battle', 1],
    zeus_bolt: ['제우스의 벼락', false, null, null], athena_aegis: ['아테나의 방패', false, null, null],
    hermes_wings: ['헤르메스의 날개', false, null, null], medusa_gaze: ['메두사의 시선', true, 'battle', 1],
    artemis_hunt: ['아르테미스의 사냥', false, null, null], poseidon_wave: ['포세이돈의 해일', true, 'battle', 1],
    hades_pact: ['하데스의 계약', false, 'run', 1], prometheus_fire: ['프로메테우스의 불', false, null, null],
    midas_touch: ['미다스의 손', false, null, null], pandora_box: ['판도라의 상자', true, 'run', 2],
  };
  assertEq(POWERS.length, 20);
  assertEq(GREEK_POWER_IDS, Object.keys(want).slice(10));
  for (const p of POWERS) {
    const w = want[p.id];
    assert(w, 'unexpected ' + p.id);
    assertEq([p.name, p.active, p.usesPer, p.uses], w, p.id);
    assertEq(p.kind, 'power'); assertEq(p.rarity, 'legendary');
    assert(typeof p.desc === 'string' && p.desc.length > 5, p.id + ' desc');
    assertEq(getItem(p.id), p, 'registered ' + p.id);
    assert(ITEMS.includes(p));
  }
  assertEq(new Set(POWERS.map(p => p.id)).size, 20);
});
test('powerUsesLeft: limited vs unlimited', () => {
  assertEq(powerUsesLeft('eternal_hush', {}), 1);
  assertEq(powerUsesLeft('eternal_hush', { eternal_hush: 1 }), 0);
  assertEq(powerUsesLeft('golden_spirit', { golden_spirit: 5 }), Infinity);
  assertEq(powerUsesLeft('nope', {}), 0);
});

// ---------- activation rules ----------
test('activatePower rejects (identity): not owned, passive, outside battle, no question, no uses', () => {
  const r = battleRun(['eternal_hush', 'mirror_knight']);
  assert(activatePower(r, 'clear_sight') === r, 'not owned');
  assert(activatePower(r, 'mirror_knight') === r, 'passive');
  assert(activatePower(r, 'nope') === r, 'unknown');
  const noQ = { ...r, battle: { ...r.battle, question: null } };
  assert(activatePower(noQ, 'eternal_hush') === noQ, 'no question');
  const reward = { ...r, status: 'reward' };
  assert(activatePower(reward, 'eternal_hush') === reward, 'not battle status');
  const noBattle = { ...r, battle: null };
  assert(activatePower(noBattle, 'eternal_hush') === noBattle, 'no battle');
  const used = activatePower(r, 'eternal_hush');
  assert(used !== r);
  assertEq(used.powerUses.eternal_hush, 1);
  assert(activatePower(used, 'eternal_hush') === used, 'no uses left');
});
test('battle-scoped uses reset on startFloor, run-scoped persist', () => {
  let r = battleRun(['eternal_hush', 'fixed_fate']);
  r = { ...r, powerUses: { eternal_hush: 1, undying_oath: 1, rewind_hand: 1, fixed_fate: 1, clear_sight: 1, void_moment: 1 } };
  const n = startFloor(r);
  assertEq(n.powerUses, { rewind_hand: 1, fixed_fate: 1 });
  assertEq(n.battle.powerFx, {}); assertEq(n.battle.bombs, 0); assertEq(n.battle.startHp, n.player.hp);
});

// ---------- 1 eternal_hush ----------
test('eternal_hush: freezes timer flag, next correct hits twice (2nd with its own combo), consumed once', () => {
  let r = activatePower(battleRun(['eternal_hush']), 'eternal_hush');
  assertEq(r.battle.powerFx, { hush: true, noTimer: true });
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
test('eternal_hush: a wrong/timeout answer consumes it without a double attack', () => {
  const b = fresh({}, {}, { powerFx: { hush: true, noTimer: true } });
  const w = answer(b, null, mkCtx({ ownedItems: P('eternal_hush') }));
  assertEq(w.result.damageDealt, 0); assertEq(w.result.damageTaken, 7); assertEq(w.battle.powerFx, {});
  const c = answer(withQ(w.battle), 0, mkCtx({ ownedItems: P('eternal_hush') }));
  assertEq(c.result.damageDealt, 10); assertEq(c.result.hits, [10]);
});

// ---------- 2 void_moment ----------
test('void_moment: wrong answer still attacks, enemy attack evaded, combo kept; consumed', () => {
  const r = activatePower(battleRun(['void_moment']), 'void_moment');
  assertEq(r.battle.powerFx, { erased: true });
  const b = { ...r.battle, combo: 3, player: mkPlayer(), enemy: mkEnemy() };
  const w = answer(b, 2, mkCtx({ ownedItems: P('void_moment') }));
  assertEq(w.result.correct, false); assertEq(w.result.damageDealt, 13); assertEq(w.result.damageTaken, 0);
  assertEq(w.result.evaded, true); assertEq(w.battle.player.hp, 100); assertEq(w.battle.combo, 3);
  assertEq(w.battle.powerFx, {});
  const t = answer(fresh({}, {}, { powerFx: { erased: true } }), null, mkCtx({ ownedItems: P('void_moment') }));
  assertEq(t.result.damageDealt, 10); assertEq(t.result.damageTaken, 0);
  const next = answer(withQ(w.battle), 2, mkCtx({ ownedItems: P('void_moment') }));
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

// ---------- 4 golden_spirit ----------
test('golden_spirit: gold x2 and slot pair payout x1.5 (rtp table unchanged)', () => {
  const base = battleRun([]);
  const gg = battleRun(['golden_spirit']);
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
  const lucky = spin({ ...addItem(m, 'golden_spirit'), rngState: seed }, 0.5);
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
  const own = P('undying_oath', 'void_moment');
  const b = fresh({ hp: 5 }, { hp: 5 }, { powerFx: { erased: true } });
  const r = answer(b, 1, mkCtx({ ownedItems: own }));
  assertEq(r.result.killed, true); assertEq(r.result.damageTaken, 0); assertEq(r.result.powersUsed, []);
});

// ---------- persistence ----------
test('power state survives JSON + migrateRun; unknown/garbage powerUses dropped', () => {
  const r = activatePower(battleRun(['eternal_hush', 'fuse_spirit']), 'eternal_hush');
  const m = migrateRun(JSON.parse(JSON.stringify(r)));
  assertEq(m.powers, ['eternal_hush', 'fuse_spirit']); assertEq(m.powerUses, { eternal_hush: 1 });
  assertEq(m.battle.powerFx, r.battle.powerFx);
  const bad = migrateRun({ ...r, powerUses: { eternal_hush: 1, nope: 3, fixed_fate: -1, clear_sight: 'x', rewind_hand: 1.5 } });
  assertEq(bad.powerUses, { eternal_hush: 1 });
});
test('migrateRun power cap with real power ids', () => {
  const r = newRun('adventurer', 0, defaultMeta(), 1);
  const m = migrateRun({ ...r, powers: ['eternal_hush', 'nope', 'eternal_hush', 'mirror_knight', 'fixed_fate', 'potion'] });
  assertEq(m.powers, ['eternal_hush', 'mirror_knight']);
  assertEq(migrateRun(m), m);
});
test('addItem: power cap 2 with real powers', () => {
  let r = newRun('adventurer', 0, defaultMeta(), 1);
  for (const id of ['eternal_hush', 'eternal_hush', 'mirror_knight', 'fixed_fate']) r = addItem(r, id);
  assertEq(r.powers, ['eternal_hush', 'mirror_knight']);
});
test('old battle without power fields still answers fine', () => {
  const b = withQ({ player: mkPlayer(), enemy: mkEnemy(), combo: 0, question: null, log: [] });
  const r = answer(b, 0, { item: q, character: CHARACTERS.adventurer, ownedItems: P('thousand_fists', 'fuse_spirit', 'eternal_hush') });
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
  const pb = count(true, ['eternal_hush'], 20000);
  assert(Math.abs(pb - 0.05) < 0.006, `boss ${pb}`);
  assertEq(count(true, ['eternal_hush', 'mirror_knight'], 3000), 0);
});
test('afterBattle: power cards follow the cap (2 powers -> never)', () => {
  let r = battleRun(['eternal_hush', 'mirror_knight'], { floor: 5 });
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
  const full = spin({ ...base, powers: ['mirror_knight', 'eternal_hush'], rngState: seed }, 0.5);
  assertEq(full.merchant.lastSpin.power, null); assertEq(full.gold, 1550); assertEq(full.powers, ['mirror_knight', 'eternal_hush']);
});
test('pickPowerId returns real unowned powers', () => {
  const owned = POWERS.slice(0, -1).map(p => p.id);
  for (let s = 1; s < 20; s++) assertEq(pickPowerId(makeRng(s), owned), POWERS[POWERS.length - 1].id);
  assertEq(pickPowerId(makeRng(1), POWERS.map(p => p.id)), null);
});

// ================= Greek powers =================
const setEnemy = (run, o) => ({ ...run, battle: { ...run.battle, enemy: { ...run.battle.enemy, ...o } } });
const setHp = (run, hp) => ({ ...run, battle: { ...run.battle, player: { ...run.battle.player, hp } }, player: { ...run.player, hp } });

test('greek battle state: startBattle/startFloor reset aegisHits, petrifyTurns, burnStacks; JSON-safe', () => {
  const b = startBattle(mkPlayer(), mkEnemy());
  assertEq([b.aegisHits, b.petrifyTurns, b.burnStacks], [0, 0, 0]);
  let r = battleRun(['athena_aegis', 'prometheus_fire']);
  r = { ...r, battle: { ...r.battle, aegisHits: 2, petrifyTurns: 1, burnStacks: 3 } };
  assertEq(JSON.parse(JSON.stringify(r.battle)), r.battle);
  const n = startFloor(r);
  assertEq([n.battle.aegisHits, n.battle.petrifyTurns, n.battle.burnStacks], [0, 0, 0]);
});
test('greek: an old battle without the new fields answers fine with every Greek passive owned', () => {
  const own = P('zeus_bolt', 'athena_aegis', 'hermes_wings', 'artemis_hunt', 'hades_pact', 'prometheus_fire', 'midas_touch');
  const b = withQ({ player: mkPlayer(), enemy: mkEnemy(), combo: 0, question: null, log: [] });
  const c = answer(b, 0, { item: q, character: CHARACTERS.adventurer, ownedItems: own });
  assertEq(c.result.damageDealt, 10 + Math.round(10 * ZEUS_BOLT_MUL));
  const w = answer(b, 1, { item: q, character: CHARACTERS.adventurer, ownedItems: own });
  assertEq(w.result.damageTaken, 7); assertEq(w.battle.aegisHits, 1); assertEq(w.battle.burnStacks, 1); assertEq(w.result.burn, Math.round(10 * BURN_ATK_MUL));
  assertEq(w.battle.petrifyTurns, 0);
});

// ---------- zeus_bolt ----------
test('zeus_bolt: a correct answer adds a bolt of round(atk x ZEUS_BOLT_MUL) after the main hit', () => {
  const own = P('zeus_bolt');
  const bolt = Math.round(10 * ZEUS_BOLT_MUL);
  assert(bolt > 0);
  const c = answer(fresh(), 0, mkCtx({ ownedItems: own }));
  assertEq(c.result.hits, [10]); assertEq(c.result.bolt, bolt); assertEq(c.result.damageDealt, 10 + bolt);
  const w = answer(fresh(), 1, mkCtx({ ownedItems: own }));
  assertEq(w.result.bolt, 0); assertEq(w.result.damageDealt, 0);
  const dead = answer(fresh({}, { hp: 5 }), 0, mkCtx({ ownedItems: own }));
  assertEq(dead.result.bolt, 0); assertEq(dead.result.hits, [10]); assert(dead.result.killed);
  const odd = answer(fresh({ atk: 13 }), 0, mkCtx({ ownedItems: own }));
  assertEq(odd.result.bolt, Math.round(13 * ZEUS_BOLT_MUL));
  // void_moment wrong-answer attack is not a correct answer: no bolt
  const er = answer(fresh({}, {}, { powerFx: { erased: true } }), 1, mkCtx({ ownedItems: own }));
  assertEq(er.result.bolt, 0); assertEq(er.result.damageDealt, 10);
  // with eternal_hush: both hits, then the bolt
  const hu = answer(fresh({}, {}, { powerFx: { hush: true, noTimer: true } }), 0, mkCtx({ ownedItems: P('zeus_bolt', 'eternal_hush') }));
  assertEq(hu.result.hits, [10, 11]); assertEq(hu.result.bolt, bolt); assertEq(hu.result.damageDealt, 21 + bolt);
});

// ---------- athena_aegis ----------
test('athena_aegis: every 3rd incoming hit (after 2 hits taken) is fully blocked; counter resets', () => {
  const own = P('athena_aegis');
  let b = fresh();
  const taken = [];
  const flags = [];
  for (let i = 0; i < 6; i++) { const r = answer(withQ(b), 1, mkCtx({ ownedItems: own })); taken.push(r.result.damageTaken); flags.push(r.result.aegis); b = r.battle; }
  assertEq(taken, [7, 7, 0, 7, 7, 0]); assertEq(flags, [false, false, true, false, false, true]);
  assertEq(b.aegisHits, 0); assertEq(b.player.hp, 100 - 28);
  // without the power the counter stays put
  assertEq(answer(fresh(), 1, mkCtx()).battle.aegisHits, 0);
});
test('athena_aegis order: void evasion first, then aegis, then rogue dodge, then mage barrier', () => {
  const own = P('athena_aegis');
  const er = answer(fresh({}, {}, { aegisHits: 2, powerFx: { erased: true } }), 1, mkCtx({ ownedItems: own }));
  assertEq(er.result.evaded, true); assertEq(er.result.aegis, false); assertEq(er.battle.aegisHits, 2);
  const ag = answer(fresh({ dodgesLeft: 1, barriersLeft: 1 }, {}, { aegisHits: 2 }), 1, mkCtx({ ownedItems: own }));
  assertEq(ag.result.aegis, true); assertEq(ag.result.dodged, false); assertEq(ag.result.barrier, false);
  assertEq(ag.battle.player.dodgesLeft, 1); assertEq(ag.battle.player.barriersLeft, 1); assertEq(ag.battle.aegisHits, 0);
  // a dodged / barrier-blocked hit is not a hit taken
  const dg = answer(fresh({ dodgesLeft: 1 }, {}, { aegisHits: 1 }), 1, mkCtx({ ownedItems: own, character: CHARACTERS.rogue }));
  assertEq(dg.result.dodged, true); assertEq(dg.battle.aegisHits, 1);
  const br = answer(fresh({ barriersLeft: 1 }, {}, { aegisHits: 1 }), 1, mkCtx({ ownedItems: own, character: CHARACTERS.mage }));
  assertEq(br.result.barrier, true); assertEq(br.battle.aegisHits, 1);
  // armor that reduces a hit to 0 means no hit taken (and aegis is not spent)
  const zero = { id: 'z', hooks: { damageTakenMul: () => 0 } };
  const z = answer(fresh({}, {}, { aegisHits: 2 }), 1, mkCtx({ ownedItems: [...own, zero] }));
  assertEq(z.result.aegis, false); assertEq(z.battle.aegisHits, 2);
  // armor still reduces hits that do land
  const half = { id: 'h', hooks: { damageTakenMul: () => 0.5 } };
  const hh = answer(fresh(), 1, mkCtx({ ownedItems: [...own, half] }));
  assertEq(hh.result.damageTaken, 4); assertEq(hh.battle.aegisHits, 1);
});

// ---------- hermes_wings ----------
test('hermes_wings: time x1.4; a correct answer in the first half of the limit deals x HERMES_FAST_MUL', () => {
  const own = P('hermes_wings');
  assertEq(getItem('hermes_wings').hooks.timeMul({}), 1.4);
  const dmg = (frac, idx = 0, extra = {}) => answer(fresh({}, {}, extra), idx, mkCtx({ ownedItems: own, answerFrac: frac })).result.damageDealt;
  const fast = Math.round(10 * HERMES_FAST_MUL);
  assert(fast > 10);
  assertEq(dmg(0.3), fast); assertEq(dmg(0.5), fast); assertEq(dmg(0.51), 10); assertEq(dmg(undefined), 10); assertEq(dmg(NaN), 10);
  assertEq(dmg(0.1, 1, { powerFx: { erased: true } }), 10, 'void_moment wrong hit gets no bonus');
  assertEq(answer(fresh(), 0, mkCtx({ answerFrac: 0.1 })).result.damageDealt, 10, 'needs the power');
});
test('qtimer.answerFrac: elapsed / limit, clamped to [0, 1], frozen while paused', () => {
  const ui = { paused: false, remainMs: 10000, deadline: 11000, limitMs: 10000 };
  assertEq(answerFrac(ui, 1000), 0); assertEq(answerFrac(ui, 6000), 0.5); assertEq(answerFrac(ui, 99999), 1);
  assert(Math.abs(answerFrac({ ...ui, paused: true, remainMs: 8000 }, 99999) - 0.2) < 1e-9);
  assertEq(answerFrac({ deadline: 5 }, 1), undefined, 'no limit -> undefined');
});

// ---------- medusa_gaze ----------
test('medusa_gaze: 2 petrified answers (no enemy damage), counter ticks on every answer; once per battle', () => {
  const r0 = setEnemy(battleRun(['medusa_gaze']), { hp: 1000, maxHp: 1000 });
  const r = activatePower(r0, 'medusa_gaze');
  assertEq(r.battle.petrifyTurns, 2); assertEq(r.powerUses.medusa_gaze, 1); assertEq(r.lastPower.id, 'medusa_gaze');
  assert(activatePower(r, 'medusa_gaze') === r, 'once per battle');
  const hp0 = r.battle.player.hp;
  let s = runAnswer(r, 1);
  assertEq(s.res.result.petrified, true); assertEq(s.res.result.damageTaken, 0); assertEq(s.run.battle.player.hp, hp0);
  assertEq(s.run.battle.petrifyTurns, 1);
  s = runAnswer({ ...s.run, battle: withQ(s.run.battle) }, 0); // a correct answer also ticks it down
  assertEq(s.res.result.petrified, true); assertEq(s.run.battle.petrifyTurns, 0);
  const t = runAnswer({ ...s.run, battle: withQ(s.run.battle) }, 1);
  assertEq(t.res.result.petrified, false); assert(t.res.result.damageTaken > 0);
  // pure combat: a petrified enemy does not attack, so aegis/dodge are not spent
  const pb = answer(fresh({ dodgesLeft: 1 }, {}, { petrifyTurns: 1, aegisHits: 2 }), null, mkCtx({ ownedItems: P('athena_aegis') }));
  assertEq(pb.result.damageTaken, 0); assertEq(pb.battle.player.dodgesLeft, 1); assertEq(pb.battle.aegisHits, 2); assertEq(pb.result.aegis, false);
  assertEq(startFloor(r).powerUses.medusa_gaze, undefined, 'battle-scoped');
  // needs a question on screen
  const noQ = { ...r0, battle: { ...r0.battle, question: null } };
  assert(activatePower(noQ, 'medusa_gaze') === noQ);
});

// ---------- artemis_hunt ----------
test('artemis_hunt: x ARTEMIS_BOSS_MUL damage against bosses only', () => {
  const own = P('artemis_hunt');
  assertEq(answer(fresh({}, { boss: true }), 0, mkCtx({ ownedItems: own })).result.damageDealt, Math.round(10 * ARTEMIS_BOSS_MUL));
  assert(ARTEMIS_BOSS_MUL > 1);
  assertEq(answer(fresh(), 0, mkCtx({ ownedItems: own })).result.damageDealt, 10);
});

// ---------- poseidon_wave ----------
test('poseidon_wave: immediate atk x POSEIDON_ATK_MUL; a kill runs the normal kill flow; once per battle', () => {
  const r = setEnemy(battleRun(['poseidon_wave']), { hp: 1000, maxHp: 1000 });
  const atk = r.battle.player.atk;
  const w = activatePower(r, 'poseidon_wave');
  const wave = Math.round(atk * POSEIDON_ATK_MUL);
  assertEq(w.battle.enemy.hp, 1000 - wave); assertEq(w.lastPower, { id: 'poseidon_wave', damage: wave, killed: false });
  assertEq(w.status, 'battle'); assertEq(w.powerUses.poseidon_wave, 1);
  assert(activatePower(w, 'poseidon_wave') === w, 'once per battle');
  const low = setEnemy(battleRun(['poseidon_wave']), { hp: 5 });
  const k = activatePower(low, 'poseidon_wave');
  assertEq(k.status, 'reward'); assertEq(k.gold, low.gold + killGold(low)); assertEq(k.pendingRewards.length, 3);
  assertEq(k.lastPower, { id: 'poseidon_wave', damage: 5, killed: true });
  assertEq(k.expGained, low.expGained + B.expPerCorrect(low.zone));
  assertEq(startFloor(chooseReward(k, null)).powerUses.poseidon_wave, undefined, 'back next battle');
});
test('poseidon_wave kill heals via heal_on_kill (weapon potential)', () => {
  const pot = { grade: 'legendary', lines: [0, 1, 2].map(() => ({ type: 'heal_on_kill', grade: 'legendary', value: 0.15 })) };
  let r = battleRun(['poseidon_wave']);
  r = { ...r, equip: { ...r.equip, weapon: { id: 'iron_sword', potential: pot } } };
  r = setHp(setEnemy(r, { hp: 5 }), 10);
  const max = r.battle.player.maxHp;
  const k = activatePower(r, 'poseidon_wave');
  assertEq(k.status, 'reward');
  assertEq(k.player.hp, Math.min(max, 10 + Math.round(max * (0.15 + 0.15 + 0.15))));
});

// ---------- hades_pact ----------
test('hades_pact: last resort after oath, revive and rewind; hp 50% then max hp -20%', () => {
  const own = P('undying_oath', 'rewind_hand', 'hades_pact');
  const b = fresh({ hp: 5, revivesLeft: 1 }, {}, { startHp: 80 });
  assertEq(answer(b, 1, mkCtx({ ownedItems: own })).result.endured, true);
  const rv = answer(b, 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1 } }));
  assertEq(rv.result.revived, true); assertEq(rv.result.hades, false);
  const b0 = fresh({ hp: 5 }, {}, { startHp: 80 });
  const rw = answer(b0, 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1 } }));
  assertEq(rw.result.rewound, true); assertEq(rw.result.hades, false);
  const hd = answer(b0, 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1, rewind_hand: 1 } }));
  assertEq(hd.result.hades, true); assertEq(hd.result.died, false); assertEq(hd.result.powersUsed, ['hades_pact']);
  assertEq(hd.battle.player.hp, 50); assertEq(hd.battle.player.maxHp, 80);
  const dd = answer(b0, 1, mkCtx({ ownedItems: own, powerUses: { undying_oath: 1, rewind_hand: 1, hades_pact: 1 } }));
  assertEq(dd.result.died, true); assertEq(dd.result.hades, false);
  // the skeleton's own revive goes before the pact
  const sk = answer(fresh({ hp: 5, revivesLeft: 1 }), 1, mkCtx({ ownedItems: P('hades_pact'), character: CHARACTERS.skeleton }));
  assertEq(sk.result.revived, true); assertEq(sk.result.powersUsed, []); assertEq(sk.battle.player.maxHp, 100);
  // odd max hp: hp = ceil(50%), clamped to the new max
  const odd = answer(fresh({ hp: 1, maxHp: 3 }), 1, mkCtx({ ownedItems: P('hades_pact') }));
  assertEq(odd.battle.player.maxHp, 2); assertEq(odd.battle.player.hp, 2);
});
test('hades_pact via run: once per run, max hp penalty persists in run.player across floors', () => {
  const r = setHp(battleRun(['hades_pact']), 1);
  const max = r.battle.player.maxHp;
  const { run } = runAnswer(r, 1);
  assertEq(run.status, 'battle'); assertEq(run.powerUses.hades_pact, 1);
  assertEq(run.player.maxHp, Math.round(max * 0.8)); assertEq(run.player.hp, Math.min(Math.ceil(max * 0.5), Math.round(max * 0.8)));
  const n = startFloor(run);
  assertEq(n.battle.player.maxHp, Math.round(max * 0.8)); assertEq(n.powerUses.hades_pact, 1);
  const n1 = setHp(n, 1);
  const d = runAnswer({ ...n1, battle: withQ(n1.battle) }, 1).run;
  assertEq(d.status, 'dead');
});

// ---------- prometheus_fire ----------
test('prometheus_fire: wrong/timeout adds a burn stack (max 3); every answer burns stacks x round(atk x BURN_ATK_MUL)', () => {
  const own = P('prometheus_fire');
  const u = Math.round(10 * BURN_ATK_MUL);
  assert(u > 0);
  let b = fresh();
  const burns = [];
  for (let i = 0; i < 4; i++) { const r = answer(withQ(b), i % 2 ? null : 1, mkCtx({ ownedItems: own })); burns.push(r.result.burn); b = r.battle; }
  assertEq(burns, [u, 2 * u, 3 * u, 3 * u]); assertEq(b.burnStacks, 3);
  const c = answer(withQ(b), 0, mkCtx({ ownedItems: own }));
  assertEq(c.result.burn, 3 * u); assertEq(c.result.damageDealt, 10 + 3 * u); assertEq(c.battle.burnStacks, 3);
  // a burn kill happens before the enemy attacks (enemy dies first)
  const k = answer(fresh({}, { hp: u }), 1, mkCtx({ ownedItems: own }));
  assertEq(k.result.killed, true); assertEq(k.result.damageTaken, 0);
  // no power -> no stacks, no burn
  const none = answer(fresh(), 1, mkCtx());
  assertEq(none.battle.burnStacks, 0); assertEq(none.result.burn, 0);
  // a correct answer with no stacks burns nothing
  assertEq(answer(fresh(), 0, mkCtx({ ownedItems: own })).result.burn, 0);
});

// ---------- midas_touch ----------
test('midas_touch: gold x MIDAS_GOLD_MUL; merchant prices and awakening x MIDAS_PRICE_MUL (x character priceMul)', () => {
  const base = battleRun([]);
  const m = battleRun(['midas_touch']);
  assertEq(killGold(m), Math.round(B.goldPerKill(m.zone, m.floor, false) * MIDAS_GOLD_MUL));
  const both = battleRun(['midas_touch', 'golden_spirit']);
  assertEq(killGold(both), Math.round(B.goldPerKill(m.zone, m.floor, false) * 2 * MIDAS_GOLD_MUL));
  assert(killGold(base) < killGold(m));
  const mr = merchantRun(1, 100);
  const id = mr.merchant.stock[0];
  const it = getItem(id);
  assertEq(merchantPrice({ ...mr, powers: ['midas_touch'] }, id), Math.max(1, Math.round(priceOf(it, mr.zone) * MIDAS_PRICE_MUL)));
  assertEq(merchantPrice({ ...mr, character: 'rogue', powers: ['midas_touch'] }, id), Math.max(1, Math.round(priceOf(it, mr.zone) * 0.9 * MIDAS_PRICE_MUL)));
  assertEq(merchantPrice(mr, id), priceOf(it, mr.zone));
  assertEq(awakenCost(mr), AWAKEN_BASE);
  assertEq(awakenCost({ ...mr, powers: ['midas_touch'] }), Math.round(AWAKEN_BASE * MIDAS_PRICE_MUL));
  assertEq(awakenCost({ ...mr, character: 'rogue', powers: ['midas_touch'] }), Math.round(AWAKEN_BASE * 0.9 * MIDAS_PRICE_MUL));
});

// ---------- pandora_box ----------
test('pandora_box: odds sum to 1, mostly good (positive expected value)', () => {
  const total = PANDORA_ODDS.reduce((s, [, p]) => s + p, 0);
  assert(Math.abs(total - 1) < 1e-9, 'sum ' + total);
  assertEq(PANDORA_ODDS.map(([k]) => k), ['kill', 'heal', 'gold', 'curse']);
  assert(PANDORA_ODDS.find(([k]) => k === 'curse')[1] <= 0.25, 'curse at most 25%');
});
test('pandora_box: each outcome via the run rng; 2 uses per run', () => {
  const base = setHp(setEnemy(battleRun(['pandora_box']), { hp: 1000, maxHp: 1000 }), 20);
  const seen = {};
  const N = 400;
  for (let s = 1; s <= N; s++) {
    const r = { ...base, gold: 50, rngState: s };
    const o = activatePower(r, 'pandora_box');
    const lp = o.lastPower;
    assertEq(lp.id, 'pandora_box'); assertEq(o.powerUses.pandora_box, 1);
    seen[lp.outcome] = (seen[lp.outcome] || 0) + 1;
    const max = r.battle.player.maxHp;
    if (lp.outcome === 'kill') {
      assertEq(o.status, 'reward'); assertEq(lp.killed, true); assertEq(o.gold, 50 + killGold(r)); assertEq(o.battle.enemy.hp, 0);
    } else if (lp.outcome === 'heal') {
      assertEq(o.battle.player.hp, max); assertEq(o.player.hp, max); assertEq(lp.amount, max - 20); assertEq(o.status, 'battle');
    } else if (lp.outcome === 'gold') {
      assertEq(o.gold, 100); assertEq(lp.amount, 50);
    } else if (lp.outcome === 'curse') {
      const loss = Math.min(Math.round(max * 0.2), 19);
      assertEq(o.battle.player.hp, 20 - loss); assertEq(o.player.hp, 20 - loss); assertEq(lp.amount, loss);
    } else assert(false, 'outcome ' + lp.outcome);
  }
  for (const [k, p] of PANDORA_ODDS) assert(Math.abs((seen[k] || 0) / N - p) < 0.08, `${k} ${seen[k]}`);
  // the curse can never kill
  let cs = 0;
  for (let s = 1; s <= N && !cs; s++) if (activatePower({ ...base, rngState: s }, 'pandora_box').lastPower.outcome === 'curse') cs = s;
  const c1 = activatePower({ ...setHp(base, 1), rngState: cs }, 'pandora_box');
  assertEq(c1.battle.player.hp, 1); assertEq(c1.lastPower.amount, 0); assertEq(c1.status, 'battle');
  // two uses per run, kept across floors
  let seed = 0;
  for (let s = 1; s <= N && !seed; s++) {
    const a = activatePower({ ...base, rngState: s }, 'pandora_box');
    if (a.lastPower.outcome !== 'kill' && activatePower(a, 'pandora_box').lastPower.outcome !== 'kill') seed = s;
  }
  assert(seed, 'non-kill seed');
  const a1 = activatePower({ ...base, rngState: seed }, 'pandora_box');
  const a2 = activatePower(a1, 'pandora_box');
  assertEq(a2.powerUses.pandora_box, 2);
  assert(activatePower(a2, 'pandora_box') === a2, 'no third use');
  assertEq(startFloor(a2).powerUses.pandora_box, 2, 'run-scoped');
});
test('pandora_box: boss "kill" takes 40% of max hp; gold with an empty purse pays at least the kill gold', () => {
  const r = battleRun(['pandora_box'], { floor: B.floorsPerZone });
  let seed = 0;
  for (let s = 1; s < 400 && !seed; s++) if (activatePower({ ...r, rngState: s }, 'pandora_box').lastPower.outcome === 'kill') seed = s;
  const max = r.battle.enemy.maxHp;
  const k = activatePower({ ...r, rngState: seed }, 'pandora_box');
  assertEq(k.status, 'battle'); assertEq(k.battle.enemy.hp, max - Math.round(max * PANDORA_BOSS_FRAC)); assertEq(k.lastPower.damage, Math.round(max * PANDORA_BOSS_FRAC));
  assertEq(k.lastPower.killed, false);
  const g0 = battleRun(['pandora_box']);
  let gs = 0;
  for (let s = 1; s < 400 && !gs; s++) if (activatePower({ ...g0, gold: 0, rngState: s }, 'pandora_box').lastPower.outcome === 'gold') gs = s;
  const g = activatePower({ ...g0, gold: 0, rngState: gs }, 'pandora_box');
  assertEq(g.gold, killGold(g0)); assertEq(g.lastPower.amount, killGold(g0));
});

// ---------- interactions ----------
test('greek interactions: void_moment + petrify, aegis + undying_oath, rewind before hades (run), zeus + artemis', () => {
  // void_moment on a petrified turn: my attack still lands, nothing hits me
  const v = answer(fresh({}, {}, { powerFx: { erased: true }, petrifyTurns: 1 }), 1, mkCtx());
  assertEq(v.result.damageDealt, 10); assertEq(v.result.damageTaken, 0); assertEq(v.battle.petrifyTurns, 0);
  // aegis blocking a lethal 3rd hit does not spend undying_oath
  const a = answer(fresh({ hp: 3 }, {}, { aegisHits: 2 }), 1, mkCtx({ ownedItems: P('athena_aegis', 'undying_oath') }));
  assertEq(a.result.aegis, true); assertEq(a.result.powersUsed, []); assertEq(a.battle.player.hp, 3);
  // rewind before hades in a real run
  const r = setHp(battleRun(['rewind_hand', 'hades_pact']), 1);
  let s = runAnswer(r, 1);
  assertEq(s.res.result.rewound, true); assertEq(s.run.powerUses.rewind_hand, 1); assertEq(s.run.powerUses.hades_pact, undefined);
  const r2 = setHp(s.run, 1);
  s = runAnswer({ ...r2, battle: withQ(r2.battle) }, 1);
  assertEq(s.res.result.hades, true); assertEq(s.run.status, 'battle'); assertEq(s.run.powerUses.hades_pact, 1);
  // zeus + artemis on a boss: the bolt is flat atk-based (no multipliers)
  const z = answer(fresh({}, { boss: true }), 0, mkCtx({ ownedItems: P('zeus_bolt', 'artemis_hunt') }));
  assertEq(z.result.damageDealt, Math.round(10 * ARTEMIS_BOSS_MUL) + Math.round(10 * ZEUS_BOLT_MUL));
});
