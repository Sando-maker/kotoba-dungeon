// Difficulty modes (chosen on the select screen, stored as run.difficulty; meta.lastDifficulty remembers the last one).
// 보통 (normal) is the base game: every multiplier is exactly 1, so normal runs behave as before difficulties existed.
//   enemyHpMul / enemyAtkMul — enemy max HP / attack (combat.makeEnemy, rounded; attack at least 1)
//   timeMul — question time limit (run.questionTimeMs)
//   priceMul — merchant prices and the awakening stone (shop.merchantPrice, potential.awakenCost)
//   healMul — HP restored between floors (run.floorHealPct)
//   pointsMul — permanent points earned from the run's EXP (meta.endRun; totalExp stays raw)
// Values tuned with the balance simulator (.superpowers/sdd/x3/difficulty-report.md).
export const DIFFICULTIES = {
  normal: { id: 'normal', name: '보통', icon: '🛡️', desc: '기본 난이도. 처음이라면 여기서부터.',
    enemyHpMul: 1, enemyAtkMul: 1, timeMul: 1, priceMul: 1, healMul: 1, pointsMul: 1 },
  hard: { id: 'hard', name: '어려움', icon: '⚔️', desc: '적이 더 아프게 때리고 시간이 짧다. 포인트 ×1.5',
    enemyHpMul: 1.05, enemyAtkMul: 1.5, timeMul: 0.85, priceMul: 1.25, healMul: 1, pointsMul: 1.5 },
  hell: { id: 'hell', name: '지옥', icon: '🔥', desc: '실수 몇 번이면 끝. 회복은 절반. 포인트 ×2.5',
    enemyHpMul: 1.15, enemyAtkMul: 2.2, timeMul: 0.7, priceMul: 1.5, healMul: 0.5, pointsMul: 2.5 },
};
export const DIFFICULTY_ORDER = ['normal', 'hard', 'hell'];
export const DEFAULT_DIFFICULTY = 'normal';

export const isDifficulty = (d) => typeof d === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTIES, d);
// The difficulty object for an id (anything invalid -> normal).
export const difficultyOf = (d) => DIFFICULTIES[isDifficulty(d) ? d : DEFAULT_DIFFICULTY];
// The next difficulty in DIFFICULTY_ORDER, wrapping (keyboard D on the select screen).
export const nextDifficulty = (d) => DIFFICULTY_ORDER[(DIFFICULTY_ORDER.indexOf(isDifficulty(d) ? d : DEFAULT_DIFFICULTY) + 1) % DIFFICULTY_ORDER.length];
