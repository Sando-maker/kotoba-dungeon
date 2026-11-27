// Run progression. Pure functions over a plain-JSON Run (item ids only); rng state lives in run.rngState.
// Run inventory shape:
//   gold: number, equip: {weapon, armor, accessory} (id|null), abilities: id[], tools: id[] (at most TOOL_CAP),
//   powers: id[] (at most POWER_CAP), powerUses: {[id]: number}. Legacy runs with `items` go through migrateRun.
// status 'merchant' (after floor B.merchantFloor's reward): merchant = {stock: id[], sold: id[], spinsLeft, lastSpin}
//   (see shop.js / slots.js); otherwise merchant is absent or null.
import { B } from './balance.js';
import { CHARACTERS } from './characters.js';
import { rngFromState } from './rng.js';
import { makeEnemy, startBattle, useTool, useHint, setQuestion } from './combat.js';
import { pickItem, buildChoices } from './question.js';
import { getItem, rollRewards, priceOf, hookProduct, hookSum, rollMerchantStock, removeWrongChoices } from './items.js';
import { META_UNLOCKS } from './meta.js';
import { POWER_CAP, getPower, powerUsesLeft, resetBattleUses } from './powers.js';

export { POWER_CAP };

export const TOOL_CAP = 6;
export const SLOTS = ['weapon', 'armor', 'accessory'];
const emptyEquip = () => ({ weapon: null, armor: null, accessory: null });

// Items whose hooks apply: equipped slots, then abilities, then powers (tools are consumables, excluded).
export function ownedItems(run) {
  const eq = run.equip || {};
  const ids = [...SLOTS.map(s => eq[s]), ...(run.abilities || []), ...(run.powers || [])];
  return ids.filter(Boolean).map(getItem).filter(Boolean);
}

// Put a weapon/armor/accessory into its slot, replacing what was there. Other ids: no-op.
export function equipItem(run, id) {
  const it = getItem(id);
  if (!it || !SLOTS.includes(it.kind)) return run;
  return { ...run, equip: { ...emptyEquip(), ...run.equip, [it.kind]: id } };
}

// Add any item by kind: slot items equip (replace), tools join the bag (ignored when full),
// abilities/powers are appended once (powers up to POWER_CAP). Unknown ids: no-op.
export function addItem(run, id) {
  const it = getItem(id);
  if (!it) return run;
  if (SLOTS.includes(it.kind)) return equipItem(run, id);
  if (it.kind === 'tool') {
    const tools = run.tools || [];
    return tools.length >= TOOL_CAP ? run : { ...run, tools: [...tools, id] };
  }
  if (it.kind === 'ability') {
    const abilities = run.abilities || [];
    return abilities.includes(id) ? run : { ...run, abilities: [...abilities, id] };
  }
  if (it.kind === 'power') {
    const powers = run.powers || [];
    return powers.includes(id) || powers.length >= POWER_CAP ? run : { ...run, powers: [...powers, id] };
  }
  return run;
}

const sellValue = (item, zone) => Math.floor(priceOf(item, zone) / 2);

// Bring any saved run to the current inventory shape (idempotent, never mutates the input).
// Current-format fields are sanitised: equip slots keep only ids of that slot's kind, abilities/powers are
// deduped and kind-checked (powers capped at POWER_CAP; powerUses keep known power ids with integer counts > 0), tools kind-checked and capped at TOOL_CAP;
// a merchant (or merchant status) gets a well-formed merchant object.
// Legacy `items`: first item per slot equipped, other slot items sold for 50% of priceOf(item, run.zone),
// tools kept up to TOOL_CAP (overflow sold the same way), abilities kept, unknown ids dropped.
export function migrateRun(run) {
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const ofKind = (kind) => (id) => typeof id === 'string' && !!getItem(id) && getItem(id).kind === kind;
  const list = (v, kind) => (Array.isArray(v) ? v.filter(ofKind(kind)) : []);
  const eq = isObj(run.equip) ? run.equip : {};
  let r = {
    ...run,
    gold: Number.isFinite(run.gold) ? run.gold : 0,
    equip: Object.fromEntries(SLOTS.map(s => [s, ofKind(s)(eq[s]) ? eq[s] : null])),
    abilities: [...new Set(list(run.abilities, 'ability'))],
    tools: list(run.tools, 'tool').slice(0, TOOL_CAP),
    powers: [...new Set(list(run.powers, 'power'))].slice(0, POWER_CAP),
    powerUses: isObj(run.powerUses)
      ? Object.fromEntries(Object.entries(run.powerUses).filter(([id, n]) => !!getPower(id) && Number.isInteger(n) && n > 0))
      : {},
  };
  if (isObj(run.merchant) || run.status === 'merchant') {
    const m = isObj(run.merchant) ? run.merchant : {};
    const ids = (v) => (Array.isArray(v) ? v.filter(id => typeof id === 'string' && !!getItem(id)) : []);
    r.merchant = {
      stock: ids(m.stock), sold: ids(m.sold),
      spinsLeft: Number.isInteger(m.spinsLeft) && m.spinsLeft > 0 ? m.spinsLeft : 0,
      lastSpin: isObj(m.lastSpin) ? m.lastSpin : null,
    };
  }
  delete r.items;
  if (!Array.isArray(run.items)) return r;
  const zone = Number.isFinite(run.zone) ? run.zone : 0;
  for (const id of run.items) {
    const it = getItem(id);
    if (!it) continue;
    if (SLOTS.includes(it.kind)) {
      if (r.equip[it.kind] === null) r = equipItem(r, id);
      else r = { ...r, gold: r.gold + sellValue(it, zone) };
    } else if (it.kind === 'tool') {
      if (r.tools.length < TOOL_CAP) r = addItem(r, id);
      else r = { ...r, gold: r.gold + sellValue(it, zone) };
    } else {
      r = addItem(r, id);
    }
  }
  return r;
}

// Run fn with an rng restored from the run; returns fn's fields plus the advanced rngState.
export function withRng(run, fn) {
  const rng = rngFromState(run.rngState);
  const out = fn(rng);
  return { ...out, rngState: rng.state() };
}

// Per-zone character charges (mage barrier, rogue dodge): full on a new run and on entering the next zone.
export const zoneCharges = (ch) => ({ barriersLeft: ch.barriersPerZone || 0, dodgesLeft: ch.dodgesPerZone || 0 });

export function newRun(characterId, startZone, meta, seed) {
  const ch = CHARACTERS[characterId];
  const owned = META_UNLOCKS.filter(u => meta.unlocks.includes(u.id));
  const sum = (k) => owned.reduce((s, u) => s + (u.effect[k] || 0), 0);
  const level = 1 + startZone * B.startLevelBonusPerZone;
  const maxHp = Math.round((B.baseHp + (level - 1) * B.hpPerLevel) * ch.hpMul) + sum('maxHp');
  const run = {
    character: characterId, startZone, zone: startZone, floor: 1, level, exp: 0, gold: 0,
    player: { hp: maxHp, maxHp, atk: B.baseAtk + (level - 1) * B.atkPerLevel + sum('atk'), revivesLeft: ch.revives, hintsLeft: ch.hintsPerFloor, ...zoneCharges(ch) },
    equip: emptyEquip(), abilities: [], tools: [], powers: [], powerUses: {},
    battle: null, pendingRewards: null, wrongThisRun: [], zonesClearedThisRun: [], expGained: 0,
    rngState: seed >>> 0, status: 'battle',
  };
  return owned.filter(u => u.effect.startItem).reduce((r, u) => addItem(r, u.effect.startItem), run);
}

// Gold for killing the current floor's enemy: B.goldPerKill x character.goldMul x product of goldMul hooks.
export function killGold(run) {
  const ch = CHARACTERS[run.character];
  const boss = run.floor === B.floorsPerZone;
  const mul = (ch && Number.isFinite(ch.goldMul) ? ch.goldMul : 1) * hookProduct(ownedItems(run), 'goldMul', { run });
  return Math.round(B.goldPerKill(run.zone, run.floor, boss) * mul);
}

// A new battle: battle-scoped power uses (powers.js usesPer 'battle') are reset; run-scoped ones persist.
export function startFloor(run) {
  return {
    ...run, status: 'battle', powerUses: resetBattleUses(run.powerUses),
    ...withRng(run, (rng) => ({ battle: startBattle(run.player, makeEnemy(run.zone, run.floor, rng)) })),
  };
}

// battle.player is authoritative while fighting; run.player is kept in sync.
export function gainExp(run, n) {
  let { level, exp } = run;
  const p = run.battle ? run.battle.player : run.player;
  let { maxHp, atk, hp } = p;
  exp += n;
  while (exp >= B.expToNext(level)) {
    exp -= B.expToNext(level);
    level += 1;
    maxHp += B.hpPerLevel; atk += B.atkPerLevel;
    hp = Math.min(maxHp, hp + B.hpPerLevel);
  }
  const player = { ...p, maxHp, atk, hp };
  return {
    ...run, level, exp, expGained: run.expGained + n, player,
    battle: run.battle ? { ...run.battle, player } : null,
  };
}

// result.powersUsed (limited passives spent by combat.answer) are added to run.powerUses.
export function onAnswered(run, { battle, result }, item) {
  let r = { ...run, battle, player: battle.player };
  if (result.powersUsed && result.powersUsed.length) r = { ...r, powerUses: spendPowers(r.powerUses, result.powersUsed) };
  if (result.correct) {
    r = gainExp(r, B.expPerCorrect(r.zone) * result.expMul);
  } else if (item && !r.wrongThisRun.includes(item.id)) {
    r = { ...r, wrongThisRun: [...r.wrongThisRun, item.id] };
  }
  if (result.killed) return afterBattle({ ...r, gold: (r.gold || 0) + killGold(r) }, true);
  if (result.died) return afterBattle(r, false);
  return r;
}

// Guarded: only a live battle can end (double clicks must not re-roll rewards).
export function afterBattle(run, won) {
  if (run.status !== 'battle' || !run.battle) return run;
  if (!won) return { ...run, status: 'dead', battle: null };
  const boss = run.floor === B.floorsPerZone;
  const out = withRng(run, (rng) => ({
    pendingRewards: rollRewards(rng, { boss, toolsFull: (run.tools || []).length >= TOOL_CAP }, ownedItems(run).map(i => i.id)).map(i => i.id),
  }));
  return {
    ...run, ...out, status: 'reward',
    zonesClearedThisRun: boss && !run.zonesClearedThisRun.includes(run.zone) ? [...run.zonesClearedThisRun, run.zone] : run.zonesClearedThisRun,
  };
}

// HP restored when leaving a reward screen (chosen or skipped); owned = ownedItems(run) for floorHealMul hooks.
export const floorHealPct = (owned = []) => B.floorHealPct * hookProduct(owned, 'floorHealMul', {});
export const floorHealAmount = (player, owned = []) => Math.min(Math.round(player.maxHp * floorHealPct(owned)), Math.max(0, player.maxHp - player.hp));

export function chooseReward(run, itemId) {
  if (run.status !== 'reward') throw new Error(`chooseReward: status is ${run.status}, not reward`);
  if (itemId !== null && !(run.pendingRewards || []).includes(itemId)) throw new Error(`not an offered reward: ${itemId}`);
  const ch = CHARACTERS[run.character];
  const hp = run.player.hp + floorHealAmount(run.player, ownedItems(run));
  const base = itemId === null ? run : addItem(run, itemId);
  const r = {
    ...base, pendingRewards: null, battle: null,
    player: { ...run.player, hp, hintsLeft: ch.hintsPerFloor }, status: 'battle',
  };
  if (run.floor === B.merchantFloor) return openMerchant(r);
  if (run.floor < B.floorsPerZone) return { ...r, floor: run.floor + 1 };
  if (run.zone >= 7) return { ...r, status: 'cleared' };
  return { ...r, zone: run.zone + 1, floor: 1, player: { ...r.player, ...zoneCharges(ch) } };
}

// Merchant visit after floor B.merchantFloor (floor stays until shop.leaveMerchant): stock rolled now and saved,
// so a reload never re-rolls it; spins = B.merchantSpins + Σ extraSpins hooks.
function openMerchant(run) {
  const equipped = SLOTS.map(s => (run.equip || {})[s]).filter(Boolean);
  const spinsLeft = B.merchantSpins + hookSum(ownedItems(run), 'extraSpins', { run });
  return {
    ...run, status: 'merchant',
    ...withRng(run, (rng) => ({ merchant: { stock: rollMerchantStock(rng, equipped), sold: [], spinsLeft, lastSpin: null } })),
  };
}

const spendPowers = (uses, ids) => ids.reduce((u, id) => ({ ...u, [id]: (Number.isInteger(u[id]) ? u[id] : 0) + 1 }), { ...(uses || {}) });

// Use an owned active power (powers.js). Allowed only in a live battle (status 'battle', enemy alive) with a question
// on screen (fixed_fate needs no question) and uses left; otherwise the same run is returned (identity).
// Effects: eternal_hush -> powerFx {hush, noTimer}; void_moment -> powerFx {erased}; clear_sight -> 2 wrong
// choices removed now + powerFx {noTimer}; fixed_fate -> normal enemy killed (normal kill flow: gold, afterBattle
// rewards, plus B.expPerCorrect(zone) EXP) or boss hp −round(50% maxHp) (killed the same way if that empties it).
// run.lastPower = {id, damage, killed} describes the activation for the UI (damage/killed only matter for fixed_fate).
export function activatePower(run, id) {
  const p = getPower(id);
  const b = run.battle;
  if (!p || !p.active || !(run.powers || []).includes(id) || powerUsesLeft(id, run.powerUses) <= 0) return run;
  if (run.status !== 'battle' || !b || !(b.enemy && b.enemy.hp > 0)) return run;
  if (id !== 'fixed_fate' && !b.question) return run;
  const spent = { ...run, powerUses: spendPowers(run.powerUses, [id]), lastPower: { id, damage: 0, killed: false } };
  const fx = { ...(b.powerFx || {}) };
  if (id === 'eternal_hush') return { ...spent, battle: { ...b, powerFx: { ...fx, hush: true, noTimer: true } } };
  if (id === 'void_moment') return { ...spent, battle: { ...b, powerFx: { ...fx, erased: true } } };
  if (id === 'clear_sight') {
    const out = withRng(spent, (rng) => ({ battle: removeWrongChoices(b, 2, rng) }));
    return { ...spent, ...out, battle: { ...out.battle, powerFx: { ...fx, noTimer: true } } };
  }
  if (id === 'fixed_fate') {
    const e = b.enemy;
    const damage = e.boss ? Math.min(e.hp, Math.round(e.maxHp * 0.5)) : e.hp;
    const enemy = { ...e, hp: e.hp - damage };
    const killed = enemy.hp <= 0;
    const log = [...(b.log || []), `운명 고정: ${e.name}에게 ${damage} 데미지`, ...(killed ? [`${e.name} 처치!`] : [])];
    const r = { ...spent, battle: { ...b, enemy, log }, lastPower: { id, damage, killed } };
    // A kill pays like one correct answer (combo 0, expMul 1) plus the normal kill gold; nothing goes to the wrong notes.
    return killed ? afterBattle(gainExp({ ...r, gold: (r.gold || 0) + killGold(r) }, B.expPerCorrect(r.zone)), true) : r;
  }
  return run;
}

export function useToolInRun(run, itemId) {
  const item = getItem(itemId);
  const tools = run.tools || [];
  const idx = tools.indexOf(itemId);
  if (!item || item.kind !== 'tool' || idx < 0 || !run.battle) return run;
  const out = withRng(run, (rng) => ({ battle: useTool(run.battle, itemId, rng) }));
  return { ...run, ...out, tools: tools.filter((_, i) => i !== idx), player: out.battle.player };
}

const RECENT_MAX = 20;
// Pick the next question for the current battle; avoids the last RECENT_MAX items (run.recentIds + recentIds).
export function nextQuestion(run, zoneData, wrongNotes, recentIds = []) {
  if (!run.battle) return run;
  const prev = Array.isArray(run.recentIds) ? run.recentIds : [];
  const exclude = new Set([...prev, ...recentIds]);
  const out = withRng(run, (rng) => {
    const item = pickItem(zoneData, rng, wrongNotes || {}, exclude);
    return { item, q: buildChoices(item, rng, 0) };
  });
  const battle = setQuestion(run.battle, out.item.id, out.q);
  return { ...run, battle, rngState: out.rngState, recentIds: [...prev, out.item.id].slice(-RECENT_MAX) };
}

export function useHintInRun(run) {
  if (!run.battle || !run.battle.question || !(run.battle.player.hintsLeft > 0)) return run;
  const out = withRng(run, (rng) => ({ battle: useHint(run.battle, rng) }));
  return { ...run, ...out, player: out.battle.player };
}
