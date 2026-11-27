import { test, assert, assertEq } from './harness.js';
import { defaultMeta } from '../js/meta.js';
import { makeRng } from '../js/rng.js';
import { newRun, startFloor, afterBattle, chooseReward, migrateRun } from '../js/run.js';
import { SYMBOLS, REELS, PAYOUTS, BET_FRACTIONS, JACKPOT_MUL, spin, canSpin, betFor, evaluate, spinReels, expectedRtp, pickPowerId } from '../js/slots.js';

function toMerchant(seed = 1, gold = 100) {
  let r = newRun('adventurer', 0, defaultMeta(), seed);
  r = afterBattle(startFloor({ ...r, floor: 3 }), true);
  return { ...chooseReward(r, null), gold };
}
const totalWeight = () => SYMBOLS.reduce((s, k) => s + REELS[k], 0);

test('slot tables: 6 symbols incl. guardian, positive weights', () => {
  assertEq(SYMBOLS.length, 6);
  assert(SYMBOLS.includes('guardian') && SYMBOLS.includes('seven'));
  assert(SYMBOLS.every(s => REELS[s] > 0), 'weights');
  assertEq(JACKPOT_MUL, 30);
  for (const s of SYMBOLS) {
    if (s === 'guardian') continue;
    assert(PAYOUTS.pair[s] >= 1.5 && PAYOUTS.pair[s] <= 2, `pair ${s}`);
    assertEq(PAYOUTS.triple[s], s === 'seven' ? 20 : 5);
  }
  const pg = REELS.guardian / totalWeight();
  assert(pg ** 3 <= 0.005, `guardian triple ${pg ** 3}`);
});
test('evaluate: pair / triple / 777 / jackpot / nothing', () => {
  assertEq(evaluate(['cherry', 'cherry', 'bell']), { kind: 'pair', mul: PAYOUTS.pair.cherry });
  assertEq(evaluate(['bell', 'seven', 'seven']), { kind: 'pair', mul: PAYOUTS.pair.seven });
  assertEq(evaluate(['bell', 'bell', 'bell']), { kind: 'triple', mul: 5 });
  assertEq(evaluate(['seven', 'seven', 'seven']), { kind: 'triple', mul: 20 });
  assertEq(evaluate(['guardian', 'guardian', 'guardian']), { kind: 'jackpot', mul: 30 });
  assertEq(evaluate(['guardian', 'guardian', 'bell']), { kind: 'none', mul: 0 });
  assertEq(evaluate(['cherry', 'bell', 'star']), { kind: 'none', mul: 0 });
});
test('expectedRtp is within 0.85..0.92', () => {
  const r = expectedRtp();
  assert(r >= 0.85 && r <= 0.92, `rtp ${r}`);
});
test('seeded 100k-spin simulation matches expectedRtp within 2%', () => {
  const rng = makeRng(20261127);
  let paid = 0;
  const N = 100000;
  for (let i = 0; i < N; i++) paid += evaluate(spinReels(rng)).mul;
  const sim = paid / N, exp = expectedRtp();
  assert(Math.abs(sim - exp) / exp <= 0.02, `sim ${sim} vs ${exp}`);
});
test('bet fractions 10/25/50% of gold, min 1', () => {
  assertEq(BET_FRACTIONS, [0.1, 0.25, 0.5]);
  assertEq(betFor(100, 0.1), 10); assertEq(betFor(100, 0.25), 25); assertEq(betFor(100, 0.5), 50);
  assertEq(betFor(7, 0.1), 1); assertEq(betFor(1, 0.5), 1); assertEq(betFor(70, 0.1), 7); assertEq(betFor(39, 0.25), 9);
});
test('spin deducts the bet, pays, decrements spins, stores lastSpin', () => {
  const m = toMerchant(3, 100);
  const r = spin(m, 0.25);
  const ls = r.merchant.lastSpin;
  assertEq(ls.bet, 25); assertEq(ls.reels.length, 3);
  assert(ls.reels.every(s => SYMBOLS.includes(s)));
  assertEq(ls.payout, Math.floor(25 * evaluate(ls.reels).mul));
  assertEq(r.gold, 100 - 25 + ls.payout);
  assertEq(r.merchant.spinsLeft, m.merchant.spinsLeft - 1);
  assert(r.rngState !== m.rngState, 'rng advanced');
  assertEq(spin(m, 0.25), r, 'deterministic');
  assertEq(m.merchant.lastSpin, null, 'input not mutated');
});
test('spins limited to spinsLeft (3 + extraSpins); rejected without gold / outside merchant / bad fraction', () => {
  let r = toMerchant(4, 1000);
  for (let i = 0; i < 3; i++) { assertEq(canSpin(r), null); r = spin(r, 0.1); }
  assertEq(r.merchant.spinsLeft, 0);
  assertEq(canSpin(r), 'spins'); assertEq(spin(r, 0.1), r);
  const broke = toMerchant(4, 0);
  assertEq(canSpin(broke), 'gold'); assertEq(spin(broke, 0.5), broke);
  const one = spin(toMerchant(4, 1), 0.5);
  assertEq(one.merchant.lastSpin.bet, 1);
  const battle = { ...toMerchant(4, 100), status: 'battle' };
  assertEq(canSpin(battle), 'status'); assertEq(spin(battle, 0.1), battle);
  const m = toMerchant(4, 100);
  assertEq(spin(m, 0.3), m, 'only the offered fractions');
});
function seedFor(pred) {
  const base = toMerchant(1, 100);
  for (let s = 1; s < 200000; s++) {
    const r = spin({ ...base, rngState: s }, 0.5);
    if (pred(r.merchant.lastSpin)) return s;
  }
  throw new Error('no seed found');
}
test('guardian jackpot: a real power (payout 0); power cap reached -> gold bet x30', () => {
  const s = seedFor(ls => ls.reels.every(x => x === 'guardian'));
  const r = spin({ ...toMerchant(1, 100), rngState: s }, 0.5);
  assert(r.merchant.lastSpin.power, 'power granted');
  assertEq(r.merchant.lastSpin.payout, 0);
  assertEq(r.gold, 100 - 50);
  assertEq(r.powers, [r.merchant.lastSpin.power]);
  // Power cap reached (real power ids): always gold.
  const full = spin({ ...toMerchant(1, 100), powers: ['eternal_hush', 'fixed_fate'], rngState: s }, 0.5);
  assertEq(full.merchant.lastSpin.power, null); assertEq(full.merchant.lastSpin.payout, 50 * 30);
  assertEq(full.gold, 1550); assertEq(full.powers, ['eternal_hush', 'fixed_fate']);
});
test('pickPowerId: null without power items, else a non-owned power', () => {
  assertEq(pickPowerId(makeRng(1), [], []), null);
  const pool = [{ id: 'a', kind: 'power' }, { id: 'b', kind: 'power' }, { id: 'c', kind: 'tool' }];
  for (let s = 1; s < 30; s++) assertEq(pickPowerId(makeRng(s), ['a'], pool), 'b');
  assertEq(pickPowerId(makeRng(1), ['a', 'b'], pool), null);
});
test('refresh-safety: spin result is in the run and survives a JSON/migrate round-trip', () => {
  const r = spin(toMerchant(6, 200), 0.5);
  const saved = migrateRun(JSON.parse(JSON.stringify(r)));
  assertEq(saved.merchant, r.merchant); assertEq(saved.gold, r.gold); assertEq(saved.rngState, r.rngState);
  // Reloading never re-rolls: the next spin continues the sequence from the saved rng.
  assertEq(spin(saved, 0.1), spin(r, 0.1));
});
