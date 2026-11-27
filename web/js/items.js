// Item catalog. Hooks are pure: (ctx) => value, ctx = {item, combo, player, isWrongNote, timeout, enemy}.
// kind: weapon | armor | accessory (one equip slot each) | tool (consumable, bag of TOOL_CAP) | ability | power.
// Combat hooks: damageMul, instakill (-> boolean, on a correct answer), onWrong (-> {damage}), timeMul,
//   damageTakenFlat (summed), damageTakenMul (multiplied), reflect (summed fraction of damage taken dealt back),
//   comboCapAdd (summed onto the character's combo cap), healOnKill (summed fraction of max HP healed on a kill).
// Weapon potentials (potential.js) add a pseudo item with these hooks via run.hookItems.
// Run hooks: goldMul (multiplied), extraSpins (summed, slot machine), floorHealMul (multiplied onto B.floorHealPct),
//   slotPairMul (multiplied onto slot pair payouts).
// Powers (kind 'power', rarity 'legendary') are defined in powers.js and registered here.
// Tools' use(battle, rng) returns a new battle; the caller removes the used tool.

import { POWERS, POWER_CAP } from './powers.js';

// Null out `count` wrong choices of the current question (no-op without a question).
export function removeWrongChoices(battle, count, rng) {
  const q = battle.question;
  if (!q) return battle;
  let idx = q.choices.map((c, i) => i).filter(i => i !== q.answerIndex && q.choices[i] !== null);
  if (rng) idx = rng.shuffle(idx);
  const kill = new Set(idx.slice(0, count));
  return { ...battle, question: { ...q, choices: q.choices.map((c, i) => (kill.has(i) ? null : c)) } };
}

export function heal(battle, pct) {
  const p = battle.player;
  return { ...battle, player: { ...p, hp: Math.min(p.maxHp, p.hp + Math.round(p.maxHp * pct)) } };
}

const READING_TYPES = ['reading', 'kanji_on', 'kanji_kun'];
const typeMul = (types, mul) => ({ damageMul: (c) => (c.item && types.includes(c.item.type) ? mul : 1) });
const healTool = (id, rarity, name, pct) => ({
  id, kind: 'tool', rarity, name, desc: `체력을 최대 체력의 ${Math.round(pct * 100)}% 회복한다.`,
  use: (b) => heal(b, pct),
});

export const ITEMS = [
  // ---- weapons ----
  { id: 'reading_blade', kind: 'weapon', rarity: 'rare', name: '독음의 검', desc: '읽기·음독·훈독 문제를 맞히면 데미지 2배.', hooks: typeMul(READING_TYPES, 2) },
  { id: 'combo_gauntlet', kind: 'weapon', rarity: 'rare', name: '연격의 장갑', desc: '콤보 1당 공격력 +5%.', hooks: { damageMul: (c) => 1 + 0.05 * c.combo } },
  { id: 'lucky_blade', kind: 'weapon', rarity: 'rare', name: '행운의 칼날', desc: '콤보 3 이상일 때 데미지 1.5배.', hooks: { damageMul: (c) => (c.combo >= 3 ? 1.5 : 1) } },
  { id: 'iron_sword', kind: 'weapon', rarity: 'common', name: '철검', desc: '모든 데미지 +20%.', hooks: { damageMul: () => 1.2 } },
  { id: 'heavy_club', kind: 'weapon', rarity: 'common', name: '묵직한 몽둥이', desc: '모든 데미지 +15%.', hooks: { damageMul: () => 1.15 } },
  { id: 'kana_hammer', kind: 'weapon', rarity: 'common', name: '가나 망치', desc: '가나 문제를 맞히면 데미지 1.5배.', hooks: typeMul(['kana'], 1.5) },
  { id: 'writing_bow', kind: 'weapon', rarity: 'common', name: '표기의 활', desc: '한자 쓰기 문제를 맞히면 데미지 1.5배.', hooks: typeMul(['writing'], 1.5) },
  { id: 'yoji_spear', kind: 'weapon', rarity: 'common', name: '사자성어 창', desc: '사자성어 문제를 맞히면 데미지 1.5배.', hooks: typeMul(['yoji'], 1.5) },
  { id: 'kanji_axe', kind: 'weapon', rarity: 'common', name: '한자 도끼', desc: '한자 음독·훈독 문제를 맞히면 데미지 1.4배.', hooks: typeMul(['kanji_on', 'kanji_kun'], 1.4) },
  { id: 'note_dagger', kind: 'weapon', rarity: 'common', name: '오답노트 단검', desc: '오답노트 문제를 맞히면 데미지 1.5배.', hooks: { damageMul: (c) => (c.isWrongNote ? 1.5 : 1) } },

  // ---- tools ----
  { id: 'eraser', kind: 'tool', rarity: 'common', name: '지우개', desc: '현재 문제의 오답 보기 2개를 지운다.', use: (b, rng) => removeWrongChoices(b, 2, rng) },
  { id: 'eraser_plus', kind: 'tool', rarity: 'rare', name: '고급 지우개', desc: '현재 문제의 오답 보기 3개를 지운다.', use: (b, rng) => removeWrongChoices(b, 3, rng) },
  { id: 'hint_scroll', kind: 'tool', rarity: 'common', name: '힌트 두루마리', desc: '현재 문제의 오답 보기 1개를 지운다.', use: (b, rng) => removeWrongChoices(b, 1, rng) },
  { id: 'skip_scroll', kind: 'tool', rarity: 'common', name: '건너뛰기 두루마리', desc: '이 문제를 건너뛴다. 피해도 없고 콤보도 유지된다.', use: (b) => ({ ...b, question: null }) },
  healTool('small_potion', 'common', '작은 물약', 0.2),
  healTool('potion', 'common', '물약', 0.4),
  healTool('big_potion', 'rare', '큰 물약', 0.7),
  healTool('bandage', 'common', '붕대', 0.15),
  healTool('herb', 'common', '약초', 0.3),
  healTool('elixir', 'rare', '엘릭서', 1),

  // ---- abilities ----
  { id: 'half_strike', kind: 'ability', rarity: 'rare', name: '반격의 일격', desc: '오답이어도 적에게 절반 데미지를 준다.', hooks: { onWrong: (c) => ({ damage: Math.max(1, Math.floor(c.player.atk / 2)) }) } },
  { id: 'yoji_execute', kind: 'ability', rarity: 'rare', name: '사자성어 처형', desc: '사자성어 문제를 맞히면 적을 즉사시킨다.', hooks: { instakill: (c) => !!c.item && c.item.type === 'yoji' } },
  { id: 'big_hourglass', kind: 'ability', rarity: 'rare', name: '큰 모래시계', desc: '제한 시간 +60%.', hooks: { timeMul: () => 1.6 } },
  { id: 'vengeance', kind: 'ability', rarity: 'rare', name: '복수심', desc: '오답일 때 적에게 공격력의 30% 데미지를 준다.', hooks: { onWrong: (c) => ({ damage: Math.max(1, Math.floor(c.player.atk * 0.3)) }) } },
  { id: 'hourglass', kind: 'ability', rarity: 'common', name: '모래시계', desc: '제한 시간 +30%.', hooks: { timeMul: () => 1.3 } },
  { id: 'pocket_watch', kind: 'ability', rarity: 'common', name: '회중시계', desc: '제한 시간 +15%.', hooks: { timeMul: () => 1.15 } },
  { id: 'crit_focus', kind: 'ability', rarity: 'common', name: '집중력', desc: '콤보 5 이상일 때 데미지 1.5배.', hooks: { damageMul: (c) => (c.combo >= 5 ? 1.5 : 1) } },
  { id: 'notebook_focus', kind: 'ability', rarity: 'common', name: '복습의 힘', desc: '오답노트 문제를 맞히면 데미지 1.3배.', hooks: { damageMul: (c) => (c.isWrongNote ? 1.3 : 1) } },
  { id: 'steady_hand', kind: 'ability', rarity: 'common', name: '침착한 손', desc: '콤보 0일 때 데미지 1.3배.', hooks: { damageMul: (c) => (c.combo === 0 ? 1.3 : 1) } },
  { id: 'thorn_armor', kind: 'ability', rarity: 'common', name: '가시 갑옷', desc: '오답일 때 적에게 3 데미지를 준다.', hooks: { onWrong: () => ({ damage: 3 }) } },

  // ---- armor (one slot) ----
  // Percentages only: enemy atk scales with the zone, so a flat −N would erase zone-0 hits and fade later.
  { id: 'leather_armor', kind: 'armor', rarity: 'common', name: '가죽 갑옷', desc: '받는 피해 −8%.', hooks: { damageTakenMul: () => 0.92 } },
  { id: 'chain_armor', kind: 'armor', rarity: 'common', name: '사슬 갑옷', desc: '받는 피해 −15%.', hooks: { damageTakenMul: () => 0.85 } },
  { id: 'padded_vest', kind: 'armor', rarity: 'common', name: '누비 조끼', desc: '받는 피해 −10%.', hooks: { damageTakenMul: () => 0.9 } },
  { id: 'spike_plate', kind: 'armor', rarity: 'common', name: '가시 판금 갑옷', desc: '받은 피해의 30%를 적에게 되돌려준다.', hooks: { reflect: () => 0.3 } },
  { id: 'guardian_robe', kind: 'armor', rarity: 'common', name: '수호의 로브', desc: '시간 초과로 받는 피해가 절반이 된다.', hooks: { damageTakenMul: (c) => (c.timeout ? 0.5 : 1) } },
  { id: 'mithril_armor', kind: 'armor', rarity: 'rare', name: '미스릴 갑옷', desc: '받는 피해 −20%.', hooks: { damageTakenMul: () => 0.8 } },
  { id: 'dragon_scale', kind: 'armor', rarity: 'rare', name: '용비늘 갑옷', desc: '받는 피해 −30%.', hooks: { damageTakenMul: () => 0.7 } },

  // ---- powers (see powers.js) ----
  ...POWERS,

  // ---- accessories (one slot) ----
  { id: 'lucky_coin', kind: 'accessory', rarity: 'common', name: '행운의 동전', desc: '얻는 골드 +25%.', hooks: { goldMul: () => 1.25 } },
  { id: 'gambler_dice', kind: 'accessory', rarity: 'common', name: '도박사의 주사위', desc: '상인의 슬롯 기계를 1번 더 돌릴 수 있다.', hooks: { extraSpins: () => 1 } },
  { id: 'focus_ring', kind: 'accessory', rarity: 'common', name: '집중의 반지', desc: '제한 시간 +20%.', hooks: { timeMul: () => 1.2 } },
  { id: 'life_pendant', kind: 'accessory', rarity: 'rare', name: '생명의 펜던트', desc: '다음 층으로 갈 때 회복량이 15%에서 30%로 늘어난다.', hooks: { floorHealMul: () => 2 } },
  { id: 'combo_charm', kind: 'accessory', rarity: 'rare', name: '콤보 부적', desc: '콤보 데미지 상한 +0.5배.', hooks: { comboCapAdd: () => 0.5 } },
  { id: 'golden_purse', kind: 'accessory', rarity: 'rare', name: '황금 지갑', desc: '얻는 골드 +50%.', hooks: { goldMul: () => 1.5 } },
];

const BY_ID = new Map(ITEMS.map(i => [i.id, i]));
export const getItem = (id) => BY_ID.get(id);

// Hook aggregation over a list of items (missing hooks contribute the identity).
export const hookProduct = (items, name, ctx = {}) => items.reduce((m, i) => m * (i && i.hooks && i.hooks[name] ? i.hooks[name](ctx) : 1), 1);
export const hookSum = (items, name, ctx = {}) => items.reduce((s, i) => s + (i && i.hooks && i.hooks[name] ? i.hooks[name](ctx) : 0), 0);

// Price formula: round(base[kind] × (1 + zone × 0.5) × rarityMul); item.price overrides the kind base.
// base: weapon/armor/accessory/ability 20, tool 10, power 40; rarityMul: common 1, rare 2.5, legendary 6.
// e.g. zone 0: common sword 20, rare 50, potion 10; zone 4: 60 / 150 / 30. Selling (migration only) pays floor(price/2).
export const PRICE_BASE = { weapon: 20, armor: 20, accessory: 20, ability: 20, tool: 10, power: 40 };
export const RARITY_PRICE_MUL = { common: 1, rare: 2.5, legendary: 6 };
export function priceOf(item, zone) {
  const base = Number.isFinite(item.price) ? item.price : (PRICE_BASE[item.kind] || 20);
  return Math.max(1, Math.round(base * (1 + (zone || 0) * 0.5) * (RARITY_PRICE_MUL[item.rarity] || 1)));
}
// Rarity class first (P(rare)=0.25, i.e. common:rare 3:1), then uniform within the class; falls back if a class is empty.
function classDraw(pool, rng) {
  const rares = pool.filter(i => i.rarity === 'rare');
  const commons = pool.filter(i => i.rarity !== 'rare');
  const wantRare = rng.next() < 0.25;
  const cls = (wantRare ? rares : commons).length ? (wantRare ? rares : commons) : (wantRare ? commons : rares);
  return cls[rng.int(cls.length)];
}
// 3 distinct items; boss guarantees >=1 rare. ownedIds: non-tool items already owned are not offered.
// toolsFull: the tool bag is at its cap, so no tool card is offered.
// Legendary swap: while fewer than POWER_CAP powers are owned (counted from ownedIds), each card independently
// becomes a random unowned, not-yet-offered power with P = POWER_CARD_P (boss POWER_CARD_P_BOSS).
export const POWER_CARD_P = 0.025;
export const POWER_CARD_P_BOSS = 0.05;
export function rollRewards(rng, { boss = false, toolsFull = false } = {}, ownedIds = []) {
  const owned = new Set(ownedIds);
  const base = ITEMS.filter(i => i.kind !== 'power' && !(toolsFull && i.kind === 'tool'));
  let pool = base.filter(i => i.kind === 'tool' || !owned.has(i.id));
  if (pool.length < 3) pool = base.slice();
  const picks = [];
  const rest = pool.slice();
  const take = (item) => { picks.push(item); rest.splice(rest.indexOf(item), 1); };
  if (boss) {
    const rares = rest.filter(i => i.rarity === 'rare');
    take((rares.length ? rares : rest)[rng.int((rares.length ? rares : rest).length)]);
  }
  while (picks.length < 3) take(classDraw(rest, rng));
  const cards = rng.shuffle(picks);
  const powersOwned = ownedIds.filter(id => { const it = BY_ID.get(id); return it && it.kind === 'power'; }).length;
  if (powersOwned >= POWER_CAP) return cards;
  const p = boss ? POWER_CARD_P_BOSS : POWER_CARD_P;
  for (let n = 0; n < cards.length; n++) {
    if (!(rng.next() < p)) continue;
    const free = POWERS.filter(pw => !owned.has(pw.id) && !cards.includes(pw));
    if (free.length) cards[n] = free[rng.int(free.length)];
  }
  return cards;
}

// Merchant stock: 3 equipment (weapon/armor/accessory; two distinct kinds guaranteed, so never 3 of one kind)
// then 2 distinct tools. With P=0.4 one equipment pick is rare, the others common; each tool is rare with P=0.2.
// excludeIds (the currently equipped ids) are never stocked; abilities and powers never are either
// (abilities stay a reward-screen thing, so the merchant is "the place to gear up").
// Falls back to the other rarity, then to any equipment kind, if a pool runs dry.
const STOCK_KINDS = ['weapon', 'armor', 'accessory'];
export function rollMerchantStock(rng, excludeIds = []) {
  const ex = new Set(excludeIds);
  const chosen = [];
  const free = (i) => !ex.has(i.id) && !chosen.includes(i.id);
  const draw = (want, ofKind, wider) => {
    const pool = [ofKind.filter(i => i.rarity === want), ofKind, wider].find(p => p.length);
    if (pool) chosen.push(pool[rng.int(pool.length)].id);
  };
  const order = rng.shuffle(STOCK_KINDS);
  const kinds = [order[0], order[1], STOCK_KINDS[rng.int(STOCK_KINDS.length)]];
  const rareAt = rng.next() < 0.4 ? rng.int(3) : -1;
  kinds.forEach((kind, n) => draw(n === rareAt ? 'rare' : 'common',
    ITEMS.filter(i => i.kind === kind && free(i)), ITEMS.filter(i => STOCK_KINDS.includes(i.kind) && free(i))));
  for (let n = 0; n < 2; n++) {
    const tools = ITEMS.filter(i => i.kind === 'tool' && free(i));
    draw(rng.next() < 0.2 ? 'rare' : 'common', tools, tools);
  }
  return chosen;
}
