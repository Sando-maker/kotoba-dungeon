// Evolution of the three non-human characters inside a run (docs/superpowers/specs/2026-12-05-evolution-design.md).
// The stage is never stored: it is computed from run.level (stage 1 Lv1–5, 2 Lv6–11, 3 Lv12+), so saves stay
// compatible and a run starting in a deep zone starts at the stage of its start level.
// Per-stage abilities are overrides on the base character (CHARACTERS keeps the stage-1 values, shown on select):
//   slime_hero — absorbMax 3 → 4 → 5; robot — wrongNoteBonus / timeMul rise a little each stage;
//   skeleton — +1 revive at stage 3 (bonusRevives; granted by run.js at the start or when Lv12 is reached, once).
import { CHARACTERS } from './characters.js';

export const EVOLVE_LEVELS = [6, 12];
const EVOLUTIONS = {
  skeleton: { forms: ['해골 전사', '해골 기사', '해골 왕'], stats: [{}, {}, {}], bonusRevives: [0, 0, 1] },
  slime_hero: { forms: ['슬라임 기사', '큰 슬라임 기사', '왕관 슬라임'], stats: [{}, { absorbMax: 4 }, { absorbMax: 5 }] },
  robot: { forms: ['안드로이드', '강화 안드로이드', '메카'], stats: [{}, { wrongNoteBonus: 2.25, timeMul: 1.6 }, { wrongNoteBonus: 2.5, timeMul: 1.7 }] },
};
export const EVOLVING = Object.keys(EVOLUTIONS);
export const isEvolving = (id) => Object.prototype.hasOwnProperty.call(EVOLUTIONS, id);

// 1 | 2 | 3 for the evolving characters; always 1 for everyone else (and for a missing/invalid level).
export function evolutionStage(charId, level) {
  if (!isEvolving(charId) || !Number.isFinite(level)) return 1;
  return 1 + EVOLVE_LEVELS.filter(l => level >= l).length;
}

// The form's name at a stage (evolving characters), else the character's own name.
export function formName(charId, stage = 1) {
  if (isEvolving(charId)) return EVOLUTIONS[charId].forms[Math.max(1, Math.min(3, stage)) - 1];
  return CHARACTERS[charId] ? CHARACTERS[charId].name : '';
}

// The character as it fights at `level` (base character + its stage's overrides). Pass this to combat.answer and
// use it for the time limit; non-evolving characters (and stage 1) get the base object itself.
export function characterAt(charId, level) {
  const ch = CHARACTERS[charId];
  const stage = evolutionStage(charId, level);
  if (!ch || stage === 1) return ch;
  return { ...ch, ...EVOLUTIONS[charId].stats[stage - 1] };
}

// The new stage when going from level `from` to level `to` evolves the character, else 0.
export function evolvedAcross(charId, from, to) {
  const a = evolutionStage(charId, from), b = evolutionStage(charId, to);
  return b > a ? b : 0;
}

// Extra revives a stage grants on top of character.revives (skeleton stage 3: +1).
export function bonusRevives(charId, stage) {
  const e = isEvolving(charId) && EVOLUTIONS[charId].bonusRevives;
  return e ? e[Math.max(1, Math.min(3, stage)) - 1] : 0;
}
