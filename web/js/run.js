// Run progression. Pure functions over a plain-JSON Run (item ids only); rng state lives in run.rngState.
import { B } from './balance.js';
import { CHARACTERS } from './characters.js';
import { rngFromState } from './rng.js';
import { makeEnemy, startBattle, useTool, useHint, setQuestion } from './combat.js';
import { pickItem, buildChoices } from './question.js';
import { getItem, rollRewards } from './items.js';
import { META_UNLOCKS } from './meta.js';

// Run fn with an rng restored from the run; returns fn's fields plus the advanced rngState.
function withRng(run, fn) {
  const rng = rngFromState(run.rngState);
  const out = fn(rng);
  return { ...out, rngState: rng.state() };
}

export function newRun(characterId, startZone, meta, seed) {
  const ch = CHARACTERS[characterId];
  const owned = META_UNLOCKS.filter(u => meta.unlocks.includes(u.id));
  const sum = (k) => owned.reduce((s, u) => s + (u.effect[k] || 0), 0);
  const level = 1 + startZone * B.startLevelBonusPerZone;
  const maxHp = Math.round((B.baseHp + (level - 1) * B.hpPerLevel) * ch.hpMul) + sum('maxHp');
  return {
    character: characterId, startZone, zone: startZone, floor: 1, level, exp: 0, gold: 0, // gold: unused, kept for save compatibility
    player: { hp: maxHp, maxHp, atk: B.baseAtk + (level - 1) * B.atkPerLevel + sum('atk'), revivesLeft: ch.revives, hintsLeft: ch.hintsPerFloor },
    items: owned.filter(u => u.effect.startItem).map(u => u.effect.startItem),
    battle: null, pendingRewards: null, wrongThisRun: [], zonesClearedThisRun: [], expGained: 0,
    rngState: seed >>> 0, status: 'battle',
  };
}

export function startFloor(run) {
  return {
    ...run, status: 'battle',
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

export function onAnswered(run, { battle, result }, item) {
  let r = { ...run, battle, player: battle.player };
  if (result.correct) {
    r = gainExp(r, B.expPerCorrect(r.zone) * result.expMul);
  } else if (item && !r.wrongThisRun.includes(item.id)) {
    r = { ...r, wrongThisRun: [...r.wrongThisRun, item.id] };
  }
  if (result.killed) return afterBattle(r, true);
  if (result.died) return afterBattle(r, false);
  return r;
}

// Guarded: only a live battle can end (double clicks must not re-roll rewards).
export function afterBattle(run, won) {
  if (run.status !== 'battle' || !run.battle) return run;
  if (!won) return { ...run, status: 'dead', battle: null };
  const boss = run.floor === B.floorsPerZone;
  const out = withRng(run, (rng) => ({
    pendingRewards: rollRewards(rng, { boss }, run.items).map(i => i.id),
  }));
  return {
    ...run, ...out, status: 'reward',
    zonesClearedThisRun: boss && !run.zonesClearedThisRun.includes(run.zone) ? [...run.zonesClearedThisRun, run.zone] : run.zonesClearedThisRun,
  };
}

// HP restored when leaving a reward screen (chosen or skipped).
export const floorHealAmount = (player) => Math.min(Math.round(player.maxHp * B.floorHealPct), Math.max(0, player.maxHp - player.hp));

export function chooseReward(run, itemId) {
  if (run.status !== 'reward') throw new Error(`chooseReward: status is ${run.status}, not reward`);
  if (itemId !== null && !(run.pendingRewards || []).includes(itemId)) throw new Error(`not an offered reward: ${itemId}`);
  const ch = CHARACTERS[run.character];
  const hp = run.player.hp + floorHealAmount(run.player);
  const r = {
    ...run, items: itemId === null ? run.items : [...run.items, itemId], pendingRewards: null, battle: null,
    player: { ...run.player, hp, hintsLeft: ch.hintsPerFloor }, status: 'battle',
  };
  if (run.floor < B.floorsPerZone) return { ...r, floor: run.floor + 1 };
  if (run.zone >= 7) return { ...r, status: 'cleared' };
  return { ...r, zone: run.zone + 1, floor: 1 };
}

export function useToolInRun(run, itemId) {
  const item = getItem(itemId);
  const idx = run.items.indexOf(itemId);
  if (!item || item.kind !== 'tool' || idx < 0 || !run.battle) return run;
  const out = withRng(run, (rng) => ({ battle: useTool(run.battle, itemId, rng) }));
  return { ...run, ...out, items: run.items.filter((_, i) => i !== idx), player: out.battle.player };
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
