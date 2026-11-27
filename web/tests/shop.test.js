import { test, assert, assertEq } from './harness.js';
import { B } from '../js/balance.js';
import { getItem, priceOf, rollMerchantStock } from '../js/items.js';
import { CHARACTERS } from '../js/characters.js';
import { defaultMeta } from '../js/meta.js';
import { makeRng } from '../js/rng.js';
import { newRun, startFloor, afterBattle, chooseReward, equipItem, migrateRun, equipId, TOOL_CAP } from '../js/run.js';
import { buy, canBuy, leaveMerchant, merchantPrice } from '../js/shop.js';

const SLOT_KINDS = ['weapon', 'armor', 'accessory'];
// Clear floor 3 (reward skipped) -> merchant.
function toMerchant(seed = 1, zone = 0, tweak = (r) => r) {
  let r = tweak(newRun('adventurer', zone, defaultMeta(), seed));
  r = afterBattle(startFloor({ ...r, floor: 3 }), true);
  return chooseReward(r, null);
}

test('floor-3 reward opens the merchant; other floors do not', () => {
  const m = toMerchant(5);
  assertEq(m.status, 'merchant'); assertEq(m.floor, 3); assertEq(m.battle, null);
  assertEq(m.merchant.stock.length, 5); assertEq(m.merchant.sold, []);
  assertEq(m.merchant.spinsLeft, B.merchantSpins); assertEq(m.merchant.lastSpin, null);
  assertEq(JSON.parse(JSON.stringify(m)), m);
  let r = afterBattle(startFloor({ ...newRun('adventurer', 0, defaultMeta(), 5), floor: 2 }), true);
  assertEq(chooseReward(r, null).status, 'battle');
  r = afterBattle(startFloor({ ...newRun('adventurer', 0, defaultMeta(), 5), floor: 4 }), true);
  assertEq(chooseReward(r, null).floor, 5);
});
test('merchant stock: 3 equipment + 2 tools, never powers/equipped, not 3 of one kind', () => {
  let rares = 0;
  const N = 400;
  for (let s = 1; s <= N; s++) {
    const m = toMerchant(s, 0, (r) => equipItem(equipItem(r, 'iron_sword'), 'leather_armor'));
    const items = m.merchant.stock.map(getItem);
    assert(items.every(Boolean), 'known ids');
    assertEq(new Set(m.merchant.stock).size, 5, 'distinct');
    const eq = items.slice(0, 3), tools = items.slice(3);
    assert(eq.every(i => SLOT_KINDS.includes(i.kind)), 'first 3 equipment');
    assert(tools.every(i => i.kind === 'tool'), 'last 2 tools');
    assert(new Set(eq.map(i => i.kind)).size >= 2, 'not 3 of one kind');
    assert(!m.merchant.stock.includes('iron_sword') && !m.merchant.stock.includes('leather_armor'), 'equipped not stocked');
    if (eq.some(i => i.rarity === 'rare')) rares++;
  }
  assert(rares / N > 0.3 && rares / N < 0.5, `rare share ${rares / N}`);
});
test('merchant stock is deterministic with the run rng', () => {
  assertEq(toMerchant(42).merchant, toMerchant(42).merchant);
  assertEq(rollMerchantStock(makeRng(9), []), rollMerchantStock(makeRng(9), []));
  const seen = new Set();
  for (let s = 1; s <= 20; s++) seen.add(toMerchant(s).merchant.stock.join());
  assert(seen.size > 10, 'varies by seed');
});
test('extraSpins hooks add slot spins', () => {
  const m = toMerchant(3, 0, (r) => equipItem(r, 'gambler_dice'));
  assertEq(m.merchant.spinsLeft, B.merchantSpins + 1);
});
test('buy: pays the zone price, routes by kind, marks sold', () => {
  let m = toMerchant(7, 2);
  m = { ...m, gold: 1000 };
  const [eqId, , , toolId] = m.merchant.stock;
  const price = priceOf(getItem(eqId), 2);
  assertEq(merchantPrice(m, eqId), price);
  let r = buy(m, eqId);
  assertEq(r.gold, 1000 - price);
  assertEq(equipId(r, getItem(eqId).kind), eqId);
  assertEq(r.merchant.sold, [eqId]);
  r = buy(r, toolId);
  assertEq(r.tools, [toolId]);
  assertEq(r.merchant.sold, [eqId, toolId]);
  assertEq(buy(r, eqId), r, 'already sold');
  assertEq(canBuy(r, eqId), 'sold');
  assertEq(m.merchant.sold, [], 'input not mutated');
});
test('buy rejects: not in stock, insufficient gold, tools full, wrong status', () => {
  const m = toMerchant(8);
  const id = m.merchant.stock[0];
  const poor = { ...m, gold: merchantPrice(m, id) - 1 };
  assertEq(buy(poor, id), poor); assertEq(canBuy(poor, id), 'gold');
  const exact = { ...m, gold: merchantPrice(m, id) };
  assertEq(buy(exact, id).gold, 0);
  const rich = { ...m, gold: 999 };
  assertEq(buy(rich, 'nope'), rich); assertEq(canBuy(rich, 'nope'), 'stock');
  const full = { ...rich, tools: Array(TOOL_CAP).fill('potion') };
  assertEq(buy(full, m.merchant.stock[3]), full); assertEq(canBuy(full, m.merchant.stock[3]), 'tools');
  const battle = { ...rich, status: 'battle' };
  assertEq(buy(battle, id), battle); assertEq(canBuy(battle, id), 'status');
  assertEq(canBuy(rich, id), null);
});
test('buy applies the character priceMul (e.g. 0.85)', () => {
  const m = { ...toMerchant(9, 3), gold: 1000 };
  const id = m.merchant.stock[0];
  const base = priceOf(getItem(id), 3);
  const ch = CHARACTERS.adventurer;
  const orig = ch.priceMul;
  try {
    ch.priceMul = 0.85;
    assertEq(merchantPrice(m, id), Math.round(base * 0.85));
    assertEq(buy(m, id).gold, 1000 - Math.round(base * 0.85));
  } finally { if (orig === undefined) delete ch.priceMul; else ch.priceMul = orig; }
  assertEq(merchantPrice(m, id), base);
});
test('buying a gambler dice adds a spin this visit', () => {
  let found = false;
  for (let s = 1; s <= 300 && !found; s++) {
    const m = toMerchant(s);
    if (!m.merchant.stock.includes('gambler_dice')) continue;
    found = true;
    const r = buy({ ...m, gold: 999 }, 'gambler_dice');
    assertEq(r.merchant.spinsLeft, m.merchant.spinsLeft + 1);
  }
  assert(found, 'some seed stocks the dice');
});
test('leaveMerchant -> floor 4 battle', () => {
  const m = toMerchant(11);
  const r = leaveMerchant(m);
  assertEq(r.status, 'battle'); assertEq(r.floor, 4); assertEq(r.merchant, null); assertEq(r.battle, null);
  const b = startFloor(r);
  assertEq(b.battle.enemy.boss, false);
  const live = startFloor(newRun('adventurer', 0, defaultMeta(), 1));
  assertEq(leaveMerchant(live), live, 'only from the merchant');
});
test('merchant run survives save/migrate round-trip; old runs without merchant still work', () => {
  const m = toMerchant(12);
  const back = migrateRun(JSON.parse(JSON.stringify(m)));
  assertEq(back.merchant, m.merchant); assertEq(back.status, 'merchant');
  const old = newRun('adventurer', 0, defaultMeta(), 1);
  delete old.merchant;
  assert(!('merchant' in migrateRun(old)) || migrateRun(old).merchant == null);
  // A merchant-status save with a missing/broken merchant still lets the player leave.
  const broken = migrateRun({ ...m, merchant: { stock: 'x' } });
  assertEq(broken.merchant.stock, []); assertEq(broken.merchant.spinsLeft, 0);
  assertEq(leaveMerchant(broken).floor, 4);
});
