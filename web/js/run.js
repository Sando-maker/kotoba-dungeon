// Run progression. Pure functions over a plain-JSON Run (item ids only); rng state lives in run.rngState.
// Run inventory shape:
//   gold: number, equip: {weapon: {id, potential}|null, armor: id|null, accessory: id|null} (potential.js), abilities: id[], tools: id[] (at most TOOL_CAP),
//   powers: id[] (at most POWER_CAP), powerUses: {[id]: number}. Legacy runs with `items` go through migrateRun.
// status 'merchant' (after floor B.merchantFloor's reward): merchant = {stock: id[], sold: id[], spinsLeft, lastSpin,
//   stockPotentials: {[weaponId]: potential}, awakenCount, lastAwaken} (see shop.js / slots.js / potential.js);
//   otherwise merchant is absent or null. status 'reward': pendingRewards id[] + pendingPotentials {[weaponId]: potential}.
import { B } from './balance.js';
import { CHARACTERS, isGender } from './characters.js';
import { evolutionStage, bonusRevives, characterAt } from './evolution.js';
import { difficultyOf, isDifficulty, DEFAULT_DIFFICULTY, capRevives } from './difficulty.js';
import { rngFromState } from './rng.js';
import { makeEnemy, startBattle, useTool, useHint, setQuestion } from './combat.js';
import { pickItem, buildChoices } from './question.js';
import { getItem, rollRewards, priceOf, hookProduct, hookSum, rollMerchantStock, removeWrongChoices } from './items.js';
import { META_UNLOCKS } from './meta.js';
import { POWER_CAP, getPower, powerUsesLeft, resetBattleUses, PETRIFY_TURNS, POSEIDON_ATK_MUL, PANDORA_ODDS,
  PANDORA_BOSS_FRAC, PANDORA_CURSE_FRAC } from './powers.js';
import { weaponOf, weaponId, potentialItem, rollNewWeaponPotential, sanitizePotential } from './potential.js';

export { POWER_CAP, weaponOf, weaponId };

export const TOOL_CAP = 6;
export const SLOTS = ['weapon', 'armor', 'accessory'];
const emptyEquip = () => ({ weapon: null, armor: null, accessory: null });

// The item id in an equipment slot (weapon instances included), or null.
export const equipId = (run, slot) => (slot === 'weapon' ? weaponId(run) : ((run && run.equip) || {})[slot] || null);
const equipIds = (run) => SLOTS.map(s => equipId(run, s)).filter(Boolean);

// Real items owned: equipped slots, then abilities, then powers (tools are consumables, excluded).
export function ownedItems(run) {
  return [...equipIds(run), ...(run.abilities || []), ...(run.powers || [])].map(getItem).filter(Boolean);
}
// Everything whose hooks apply: ownedItems plus the equipped weapon's potential (a pseudo item, potential.js).
// Use this for hook aggregation (combat ctx, gold, time, spins...); ownedItems for showing/excluding real items.
export function hookItems(run) {
  const w = weaponOf(run);
  const p = w ? potentialItem(w.potential) : null;
  return p ? [...ownedItems(run), p] : ownedItems(run);
}

// Put a weapon/armor/accessory into its slot, replacing what was there. A weapon becomes {id, potential}
// (potential defaults to null). Other ids: no-op.
export function equipItem(run, id, potential = null) {
  const it = getItem(id);
  if (!it || !SLOTS.includes(it.kind)) return run;
  const v = it.kind === 'weapon' ? { id, potential: potential || null } : id;
  return { ...run, equip: { ...emptyEquip(), ...run.equip, [it.kind]: v } };
}

// Add any item by kind: slot items equip (replace; `potential` only matters for weapons), tools join the bag
// (ignored when full), abilities/powers are appended once (powers up to POWER_CAP). Unknown ids: no-op.
export function addItem(run, id, potential = null) {
  const it = getItem(id);
  if (!it) return run;
  if (SLOTS.includes(it.kind)) return equipItem(run, id, potential);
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
  // equip.weapon: a legacy string id becomes {id, potential: null}; an instance keeps a sanitised potential.
  const w = eq.weapon;
  const weapon = ofKind('weapon')(w) ? { id: w, potential: null }
    : (isObj(w) && ofKind('weapon')(w.id) ? { id: w.id, potential: sanitizePotential(w.potential) } : null);
  // {[id]: potential} kept only for weapon ids in `ids` with a valid potential.
  const potMap = (v, ids) => (isObj(v) ? Object.fromEntries(Object.entries(v)
    .filter(([id]) => ids.includes(id) && ofKind('weapon')(id)).map(([id, p]) => [id, sanitizePotential(p)]).filter(([, p]) => p)) : {});
  let r = {
    ...run,
    gender: isGender(run.gender) ? run.gender : 'f',
    difficulty: isDifficulty(run.difficulty) ? run.difficulty : DEFAULT_DIFFICULTY,
    gold: Number.isFinite(run.gold) ? run.gold : 0,
    equip: { weapon, ...Object.fromEntries(SLOTS.filter(s => s !== 'weapon').map(s => [s, ofKind(s)(eq[s]) ? eq[s] : null])) },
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
      stockPotentials: potMap(m.stockPotentials, ids(m.stock)),
      awakenCount: Number.isInteger(m.awakenCount) && m.awakenCount > 0 ? m.awakenCount : 0,
      lastAwaken: isObj(m.lastAwaken) && sanitizePotential(m.lastAwaken.after)
        ? { before: sanitizePotential(m.lastAwaken.before), after: sanitizePotential(m.lastAwaken.after),
          gradeUp: !!m.lastAwaken.gradeUp, resonance: !!m.lastAwaken.resonance }
        : null,
    };
  }
  // A live battle carries the run's difficulty (combat.answer's guard blockMul).
  if (isObj(run.battle)) r.battle = { ...run.battle, difficulty: r.difficulty };
  if (Array.isArray(run.pendingRewards)) r.pendingPotentials = potMap(run.pendingPotentials, run.pendingRewards);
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

// Base attack at a level for a character: round((baseAtk + (level−1)×atkPerLevel) × atkMul). Flat atk from meta unlocks
// is added on top and never scaled; level-ups add the difference between consecutive levels (so atkMul 1 → +atkPerLevel).
export const baseAtkAt = (level, ch) => Math.round((B.baseAtk + (level - 1) * B.atkPerLevel) * (ch && Number.isFinite(ch.atkMul) ? ch.atkMul : 1));

// gender: 'f'|'m', cosmetic only (sprite choice); anything else becomes 'f'.
// difficulty: a difficulty.js id (anything else becomes 'normal'); applied by makeEnemy, questionTimeMs, prices, floor heal, points.
export function newRun(characterId, startZone, meta, seed, gender = 'f', difficulty = DEFAULT_DIFFICULTY) {
  const ch = CHARACTERS[characterId];
  const owned = META_UNLOCKS.filter(u => meta.unlocks.includes(u.id));
  const sum = (k) => owned.reduce((s, u) => s + (u.effect[k] || 0), 0);
  const level = 1 + startZone * B.startLevelBonusPerZone;
  const maxHp = Math.round((B.baseHp + (level - 1) * B.hpPerLevel) * ch.hpMul) + sum('maxHp');
  const run = {
    character: characterId, gender: isGender(gender) ? gender : 'f', difficulty: isDifficulty(difficulty) ? difficulty : DEFAULT_DIFFICULTY, startZone, zone: startZone, floor: 1, level, exp: 0, gold: 0,
    player: { hp: maxHp, maxHp, atk: baseAtkAt(level, ch) + sum('atk'), revivesLeft: capRevives(ch.revives + bonusRevives(characterId, evolutionStage(characterId, level)), difficulty), hintsLeft: ch.hintsPerFloor, ...zoneCharges(ch) },
    equip: emptyEquip(), abilities: [], tools: [], powers: [], powerUses: {},
    battle: null, pendingRewards: null, wrongThisRun: [], zonesClearedThisRun: [], expGained: 0,
    rngState: seed >>> 0, status: 'battle',
  };
  // A starting weapon is a new weapon: it may roll a potential (run rng).
  return owned.filter(u => u.effect.startItem).reduce((r, u) => {
    const it = getItem(u.effect.startItem);
    if (!it || it.kind !== 'weapon') return addItem(r, u.effect.startItem);
    const out = withRng(r, (rng) => ({ p: rollNewWeaponPotential(rng) }));
    return { ...addItem(r, u.effect.startItem, out.p), rngState: out.rngState };
  }, run);
}

// Gold for killing the current floor's enemy: B.goldPerKill x character.goldMul x product of goldMul hooks.
export function killGold(run) {
  const ch = CHARACTERS[run.character];
  const boss = run.floor === B.floorsPerZone;
  const mul = (ch && Number.isFinite(ch.goldMul) ? ch.goldMul : 1) * hookProduct(hookItems(run), 'goldMul', { run });
  return Math.round(B.goldPerKill(run.zone, run.floor, boss) * mul);
}

// A new battle: battle-scoped power uses (powers.js usesPer 'battle') are reset; run-scoped ones persist.
export function startFloor(run) {
  return {
    ...run, status: 'battle', powerUses: resetBattleUses(run.powerUses),
    ...withRng(run, (rng) => ({ battle: { ...startBattle(run.player, makeEnemy(run.zone, run.floor, rng, run.difficulty)), difficulty: run.difficulty } })),
  };
}

// battle.player is authoritative while fighting; run.player is kept in sync. Evolution's extra revive (skeleton
// stage 3) is added here when a level-up reaches its stage, and by newRun when the run starts there.
export function gainExp(run, n) {
  let { level, exp } = run;
  const p = run.battle ? run.battle.player : run.player;
  let { maxHp, atk, hp } = p;
  const ch = CHARACTERS[run.character];
  exp += n;
  while (exp >= B.expToNext(level)) {
    exp -= B.expToNext(level);
    level += 1;
    maxHp += B.hpPerLevel; atk += baseAtkAt(level, ch) - baseAtkAt(level - 1, ch);
    hp = Math.min(maxHp, hp + B.hpPerLevel);
  }
  // Evolution (evolution.js): reaching a stage that grants revives adds them once (levels only go up); the run's total
  // revives (character + stage bonus) never exceed the difficulty's reviveCap.
  const granted = (lv) => capRevives(ch.revives + bonusRevives(run.character, evolutionStage(run.character, lv)), run.difficulty);
  const extra = granted(level) - granted(run.level);
  const player = { ...p, maxHp, atk, hp, ...(extra > 0 ? { revivesLeft: (p.revivesLeft || 0) + extra } : {}) };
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
  // Weapon cards carry their potential (rolled now, shown on the card, equipped by chooseReward).
  const out = withRng(run, (rng) => {
    const pendingRewards = rollRewards(rng, { boss, toolsFull: (run.tools || []).length >= TOOL_CAP }, ownedItems(run).map(i => i.id)).map(i => i.id);
    return { pendingRewards, pendingPotentials: rollOfferPotentials(rng, pendingRewards) };
  });
  return {
    ...run, ...out, status: 'reward',
    zonesClearedThisRun: boss && !run.zonesClearedThisRun.includes(run.zone) ? [...run.zonesClearedThisRun, run.zone] : run.zonesClearedThisRun,
  };
}

// {[weaponId]: potential} for the weapon ids in `ids` that roll one (rollNewWeaponPotential each, in order).
function rollOfferPotentials(rng, ids) {
  const out = {};
  for (const id of ids) {
    const it = getItem(id);
    if (!it || it.kind !== 'weapon') continue;
    const p = rollNewWeaponPotential(rng);
    if (p) out[id] = p;
  }
  return out;
}

// HP restored when leaving a reward screen (chosen or skipped); owned = ownedItems(run) for floorHealMul hooks;
// difficulty = run.difficulty (its healMul; normal ×1).
export const floorHealPct = (owned = [], difficulty) => B.floorHealPct * hookProduct(owned, 'floorHealMul', {}) * difficultyOf(difficulty).healMul;
export const floorHealAmount = (player, owned = [], difficulty) =>
  Math.min(Math.round(player.maxHp * floorHealPct(owned, difficulty)), Math.max(0, player.maxHp - player.hp));

// Question time limit (ms): B.timeLimitSec(zone) × character timeMul (robot: by evolution stage) × Π timeMul hooks
// × difficulty timeMul, rounded.
export function questionTimeMs(run) {
  const ch = characterAt(run.character, run.level);
  const mul = hookItems(run).reduce((m, it) => m * (it.hooks && it.hooks.timeMul ? it.hooks.timeMul({}) : 1), 1);
  return Math.round(B.timeLimitSec(run.zone) * ch.timeMul * mul * difficultyOf(run.difficulty).timeMul * 1000);
}

export function chooseReward(run, itemId) {
  if (run.status !== 'reward') throw new Error(`chooseReward: status is ${run.status}, not reward`);
  if (itemId !== null && !(run.pendingRewards || []).includes(itemId)) throw new Error(`not an offered reward: ${itemId}`);
  const ch = CHARACTERS[run.character];
  const hp = run.player.hp + floorHealAmount(run.player, hookItems(run), run.difficulty);
  const base = itemId === null ? run : addItem(run, itemId, (run.pendingPotentials || {})[itemId] || null);
  const r = {
    ...base, pendingRewards: null, pendingPotentials: null, battle: null,
    player: { ...run.player, hp, hintsLeft: ch.hintsPerFloor }, status: 'battle',
  };
  if (run.floor === B.merchantFloor) return openMerchant(r);
  if (run.floor < B.floorsPerZone) return { ...r, floor: run.floor + 1 };
  if (run.zone >= 7) return { ...r, status: 'cleared' };
  return { ...r, zone: run.zone + 1, floor: 1, player: { ...r.player, ...zoneCharges(ch) } };
}

// Merchant visit after floor B.merchantFloor (floor stays until shop.leaveMerchant): stock rolled now and saved,
// so a reload never re-rolls it; spins = B.merchantSpins + character.extraSpins (pirate) + Σ extraSpins hooks.
function openMerchant(run) {
  const ch = CHARACTERS[run.character];
  const charSpins = ch && Number.isInteger(ch.extraSpins) ? ch.extraSpins : 0;
  const spinsLeft = B.merchantSpins + charSpins + hookSum(hookItems(run), 'extraSpins', { run });
  return {
    ...run, status: 'merchant',
    ...withRng(run, (rng) => {
      const stock = rollMerchantStock(rng, equipIds(run));
      return { merchant: { stock, sold: [], spinsLeft, lastSpin: null, stockPotentials: rollOfferPotentials(rng, stock), awakenCount: 0, lastAwaken: null } };
    }),
  };
}

const spendPowers = (uses, ids) => ids.reduce((u, id) => ({ ...u, [id]: (Number.isInteger(u[id]) ? u[id] : 0) + 1 }), { ...(uses || {}) });

// Use an owned active power (powers.js). Allowed only in a live battle (status 'battle', enemy alive) with a question
// on screen (the damaging powers fixed_fate / poseidon_wave / pandora_box need no question) and uses left;
// otherwise the same run is returned (identity).
// Effects: eternal_hush -> powerFx {hush, noTimer}; void_moment -> powerFx {erased}; clear_sight -> 2 wrong
// choices removed now + powerFx {noTimer}; medusa_gaze -> battle.petrifyTurns = PETRIFY_TURNS;
// fixed_fate -> normal enemy killed or boss hp −round(50% maxHp); poseidon_wave -> min(hp, round(atk × POSEIDON_ATK_MUL)) damage;
// pandora_box -> one PANDORA_ODDS outcome rolled with the run rng (kill like fixed_fate but boss −40%, full heal,
// gold ×2 (at least + killGold), curse −round(20% maxHp) hp, never below 1).
// A power kill takes the normal kill flow (powerStrike): heal_on_kill hooks, kill gold, B.expPerCorrect(zone) EXP,
// afterBattle rewards. run.lastPower = {id, damage, killed} (pandora adds outcome and amount) describes the
// activation for the UI.
const QUESTIONLESS = ['fixed_fate', 'poseidon_wave', 'pandora_box'];
export function activatePower(run, id) {
  const p = getPower(id);
  const b = run.battle;
  if (!p || !p.active || !(run.powers || []).includes(id) || powerUsesLeft(id, run.powerUses) <= 0) return run;
  if (run.status !== 'battle' || !b || !(b.enemy && b.enemy.hp > 0)) return run;
  if (!QUESTIONLESS.includes(id) && !b.question) return run;
  const spent = { ...run, powerUses: spendPowers(run.powerUses, [id]), lastPower: { id, damage: 0, killed: false } };
  const fx = { ...(b.powerFx || {}) };
  if (id === 'eternal_hush') return { ...spent, battle: { ...b, powerFx: { ...fx, hush: true, noTimer: true } } };
  if (id === 'void_moment') return { ...spent, battle: { ...b, powerFx: { ...fx, erased: true } } };
  if (id === 'clear_sight') {
    const out = withRng(spent, (rng) => ({ battle: removeWrongChoices(b, 2, rng) }));
    return { ...spent, ...out, battle: { ...out.battle, powerFx: { ...fx, noTimer: true } } };
  }
  if (id === 'medusa_gaze') {
    return { ...spent, battle: { ...b, petrifyTurns: PETRIFY_TURNS, log: [...(b.log || []), `메두사의 시선: ${b.enemy.name}이(가) 돌이 되었다`] } };
  }
  const e = b.enemy;
  if (id === 'fixed_fate') return powerStrike(spent, '운명 고정', e.boss ? Math.round(e.maxHp * 0.5) : e.hp);
  if (id === 'poseidon_wave') return powerStrike(spent, '포세이돈의 해일', Math.round(b.player.atk * POSEIDON_ATK_MUL));
  if (id === 'pandora_box') return openPandora(spent);
  return run;
}

// Damage the current enemy by min(hp, damage) from an active power; a kill takes the normal kill flow.
function powerStrike(spent, label, rawDamage, extra = {}) {
  const b = spent.battle;
  const e = b.enemy;
  const damage = Math.max(0, Math.min(e.hp, rawDamage));
  const enemy = { ...e, hp: e.hp - damage };
  const killed = enemy.hp <= 0;
  const log = [...(b.log || []), `${label}: ${e.name}에게 ${damage} 데미지`, ...(killed ? [`${e.name} 처치!`] : [])];
  let player = b.player;
  if (killed) {
    // healOnKill hooks (weapon potential) apply to a power kill as to a combat kill.
    const frac = hookSum(hookItems(spent), 'healOnKill', { enemy, player });
    const heal = frac > 0 ? Math.min(Math.round(player.maxHp * frac), Math.max(0, player.maxHp - player.hp)) : 0;
    if (heal > 0) { player = { ...player, hp: player.hp + heal }; log.push(`체력 ${heal} 회복`); }
  }
  const r = { ...spent, battle: { ...b, enemy, log, player }, player, lastPower: { id: spent.lastPower.id, damage, killed, ...extra } };
  // A kill pays like one correct answer (combo 0, expMul 1) plus the normal kill gold; nothing goes to the wrong notes.
  return killed ? afterBattle(gainExp({ ...r, gold: (r.gold || 0) + killGold(r) }, B.expPerCorrect(r.zone)), true) : r;
}

// pandora_box: roll one PANDORA_ODDS outcome with the run rng (see powers.js for the table).
function openPandora(spent) {
  const out = withRng(spent, (rng) => {
    let x = rng.next();
    let outcome = PANDORA_ODDS[PANDORA_ODDS.length - 1][0];
    for (const [k, pr] of PANDORA_ODDS) { x -= pr; if (x < 0) { outcome = k; break; } }
    return { outcome };
  });
  const r = { ...spent, rngState: out.rngState };
  const b = r.battle;
  const e = b.enemy;
  const pl = b.player;
  const done = (player, amount, line, extra = {}) => ({
    ...r, ...extra, player, battle: { ...b, player, log: [...(b.log || []), line] },
    lastPower: { id: 'pandora_box', damage: 0, killed: false, outcome: out.outcome, amount },
  });
  if (out.outcome === 'kill') {
    return powerStrike(r, '판도라의 상자', e.boss ? Math.round(e.maxHp * PANDORA_BOSS_FRAC) : e.hp, { outcome: 'kill', amount: 0 });
  }
  if (out.outcome === 'heal') {
    const amount = Math.max(0, pl.maxHp - pl.hp);
    return done({ ...pl, hp: Math.max(pl.hp, pl.maxHp) }, amount, `판도라의 상자: 체력 ${amount} 회복`);
  }
  if (out.outcome === 'gold') {
    const amount = Math.max(r.gold || 0, killGold(r));
    return done(pl, amount, `판도라의 상자: 골드 ${amount} 획득`, { gold: (r.gold || 0) + amount });
  }
  const amount = Math.max(0, Math.min(Math.round(pl.maxHp * PANDORA_CURSE_FRAC), pl.hp - 1));
  return done({ ...pl, hp: pl.hp - amount }, amount, `판도라의 상자: 꽝! 체력 ${amount} 감소`);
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
