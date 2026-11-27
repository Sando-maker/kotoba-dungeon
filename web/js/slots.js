// Merchant slot machine. Pure and deterministic with the run rng; the result is written into the run
// (merchant.lastSpin, gold, spinsLeft) so callers save it BEFORE animating — a reload can never re-roll.
import { ITEMS, hookProduct } from './items.js';
import { addItem, withRng, POWER_CAP, ownedItems } from './run.js';

export const SYMBOLS = ['cherry', 'bell', 'diamond', 'star', 'seven', 'guardian'];
// Each of the 3 reels draws independently with these weights (total 26).
export const REELS = { cherry: 6, bell: 5, diamond: 5, star: 4, seven: 3, guardian: 3 };
// Bet multipliers (the payout includes the stake back). Pairs: exactly two equal non-guardian symbols.
// Guardian x3 is the jackpot: a random power, or JACKPOT_MUL x bet in gold when none can be given.
export const PAYOUTS = {
  pair: { cherry: 1.5, bell: 1.5, diamond: 2, star: 1.5, seven: 2 },
  triple: { cherry: 5, bell: 5, diamond: 5, star: 5, seven: 20 },
};
export const JACKPOT_MUL = 30;
export const BET_FRACTIONS = [0.1, 0.25, 0.5];

const TOTAL = SYMBOLS.reduce((s, k) => s + REELS[k], 0);

export function spinReels(rng) {
  const one = () => {
    let x = rng.next() * TOTAL;
    for (const s of SYMBOLS) { x -= REELS[s]; if (x < 0) return s; }
    return SYMBOLS[SYMBOLS.length - 1];
  };
  return [one(), one(), one()];
}

// -> {kind: 'jackpot' | 'triple' | 'pair' | 'none', mul}; the jackpot counts as JACKPOT_MUL.
// pairMul (Π slotPairMul hooks, e.g. golden_spirit ×1.5) scales pair payouts only.
export function evaluate(reels, pairMul = 1) {
  const [a, b, c] = reels;
  if (a === b && b === c) return a === 'guardian' ? { kind: 'jackpot', mul: JACKPOT_MUL } : { kind: 'triple', mul: PAYOUTS.triple[a] };
  const pair = a === b || a === c ? a : (b === c ? b : null);
  if (pair && pair !== 'guardian') return { kind: 'pair', mul: PAYOUTS.pair[pair] * pairMul };
  return { kind: 'none', mul: 0 };
}

// Exact return-to-player from the tables (jackpot valued at JACKPOT_MUL):
// Σ_s≠guardian [3p²(1−p)·pair_s + p³·triple_s] + p_guardian³·JACKPOT_MUL. Currently ≈ 0.8864.
// This is the base table only: slotPairMul hooks (golden_spirit) raise a holder's RTP above it by design.
export function expectedRtp() {
  return SYMBOLS.reduce((sum, s) => {
    const p = REELS[s] / TOTAL;
    if (s === 'guardian') return sum + p ** 3 * JACKPOT_MUL;
    return sum + 3 * p * p * (1 - p) * PAYOUTS.pair[s] + p ** 3 * PAYOUTS.triple[s];
  }, 0);
}

export const betFor = (gold, fraction) => Math.max(1, Math.floor(gold * fraction));

// A random power the player does not own yet, or null (none defined / all owned). Consumes rng only when picking.
export function pickPowerId(rng, ownedPowerIds = [], pool = ITEMS) {
  const free = pool.filter(i => i.kind === 'power' && !ownedPowerIds.includes(i.id));
  return free.length ? free[rng.int(free.length)].id : null;
}

// Why the machine cannot spin ('status' | 'spins' | 'gold'), or null.
// Π slotPairMul hooks of the run's owned items (golden_spirit ×1.5); spin() and the UI pay table use it.
export const pairMulOf = (run) => hookProduct(ownedItems(run), 'slotPairMul', { run });

export function canSpin(run) {
  if (run.status !== 'merchant' || !run.merchant) return 'status';
  if (!(run.merchant.spinsLeft > 0)) return 'spins';
  if (!((run.gold || 0) >= 1)) return 'gold';
  return null;
}

// Spin with bet = betFor(gold, fraction), fraction ∈ BET_FRACTIONS. Rejected -> the same run.
// Returns the run with gold − bet + payout, spinsLeft − 1 and merchant.lastSpin = {reels, bet, payout, power}
// (payout = gold paid, floor(bet × mul); power = id granted by the jackpot, else null).
export function spin(run, fraction) {
  if (canSpin(run) !== null || !BET_FRACTIONS.includes(fraction)) return run;
  const bet = betFor(run.gold, fraction);
  const out = withRng(run, (rng) => {
    const reels = spinReels(rng);
    const { kind, mul } = evaluate(reels, pairMulOf(run));
    const owned = run.powers || [];
    const power = kind === 'jackpot' && owned.length < POWER_CAP ? pickPowerId(rng, owned) : null;
    return { reels, power, payout: power ? 0 : Math.floor(bet * mul) };
  });
  const { reels, power, payout } = out;
  const r = { ...run, rngState: out.rngState, gold: run.gold - bet + payout };
  const withPower = power ? addItem(r, power) : r;
  return { ...withPower, merchant: { ...run.merchant, spinsLeft: run.merchant.spinsLeft - 1, lastSpin: { reels, bet, payout, power } } };
}
