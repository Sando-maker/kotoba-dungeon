// The player's hero sprite with evolution: evolving characters at stage ≥ 2 use `${id}_${stage}` when that sprite
// is registered in SPRITES, else the base key (sprites/index.js heroSpriteKey: id, or `${id}_m` for boys).
import { SPRITES, heroSpriteKey as baseHeroKey, spriteEl } from '../sprites/index.js';
import { isEvolving, evolutionStage } from '../evolution.js';

export function heroSpriteKey(charId, gender = 'f', stage = 1) {
  if (stage >= 2 && isEvolving(charId)) {
    const key = `${charId}_${stage}`;
    if (SPRITES[key]) return key;
  }
  return baseHeroKey(charId, gender);
}
// characterEl with a stage: opts.gender, opts.stage (default 1), the rest are spriteEl opts.
export function heroEl(charId, { gender = 'f', stage = 1, ...opts } = {}) { return spriteEl(heroSpriteKey(charId, gender, stage), opts); }
// The run's hero at its current level.
export const runHeroEl = (run, opts = {}) => heroEl(run.character, { gender: run.gender, stage: evolutionStage(run.character, run.level), ...opts });
