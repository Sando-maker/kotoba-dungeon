// Merchant (status 'merchant', run.merchant = {stock, sold, spinsLeft, lastSpin}); pure functions over the run.
// The stock is rolled by run.js when the merchant opens (items.rollMerchantStock); the slot machine is slots.js.
import { B } from './balance.js';
import { CHARACTERS } from './characters.js';
import { getItem, priceOf, hookSum } from './items.js';
import { addItem, TOOL_CAP } from './run.js';
import { powerPriceMul } from './powers.js';
import { difficultyOf } from './difficulty.js';

// priceOf(item, zone) × character priceMul (default 1) × owned powers' priceMul (midas_touch) × difficulty priceMul,
// rounded, at least 1.
export function merchantPrice(run, id) {
  const it = getItem(id);
  if (!it) return Infinity;
  const ch = CHARACTERS[run.character] || {};
  const mul = (Number.isFinite(ch.priceMul) ? ch.priceMul : 1) * powerPriceMul(run.powers) * difficultyOf(run.difficulty).priceMul;
  return Math.max(1, Math.round(priceOf(it, run.zone) * mul));
}

// Why `id` cannot be bought right now ('status' | 'stock' | 'sold' | 'gold' | 'tools'), or null if it can.
export function canBuy(run, id) {
  if (run.status !== 'merchant' || !run.merchant) return 'status';
  if (!run.merchant.stock.includes(id) || !getItem(id)) return 'stock';
  if (run.merchant.sold.includes(id)) return 'sold';
  if ((run.gold || 0) < merchantPrice(run, id)) return 'gold';
  if (getItem(id).kind === 'tool' && (run.tools || []).length >= TOOL_CAP) return 'tools';
  return null;
}

// Pay and take the item (slot items replace the equipped one; the UI confirms first; a weapon comes with its
// merchant.stockPotentials entry). Rejected -> the same run. The awakening stone is potential.awaken.
// An item with an extraSpins hook (gambler's dice) also adds its spins to this visit.
export function buy(run, id) {
  if (canBuy(run, id) !== null) return run;
  const it = getItem(id);
  const r = addItem({ ...run, gold: run.gold - merchantPrice(run, id) }, id, (run.merchant.stockPotentials || {})[id] || null);
  const m = run.merchant;
  return { ...r, merchant: { ...m, sold: [...m.sold, id], spinsLeft: m.spinsLeft + hookSum([it], 'extraSpins', { run: r }) } };
}

// Leave for the next floor; the caller then startFloor()s. Only from the merchant.
export function leaveMerchant(run) {
  if (run.status !== 'merchant') return run;
  return { ...run, status: 'battle', floor: B.merchantFloor + 1, merchant: null, battle: null };
}
