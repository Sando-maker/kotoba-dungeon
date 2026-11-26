// Player at zone start: level = 1 + zone*startLevelBonusPerZone.
const LV_BONUS = 3;
const playerAtk = (zone) => 10 + zone * LV_BONUS * 2;   // baseAtk + (lv-1)*atkPerLevel
const playerHp = (zone) => 30 + zone * LV_BONUS * 5;    // baseHp + (lv-1)*hpPerLevel

export const B = {
  baseHp: 30, baseAtk: 10, hpPerLevel: 5, atkPerLevel: 2,
  expToNext: (lv) => 10 * lv,
  expPerCorrect: (zone) => 2 + zone,
  goldPerCorrect: (zone) => 1 + zone,
  questionsPerEnemy: [3, 5],
  // Normal floors 1-4: 3.2..4.4 player hits to kill; floor 5 boss: 8 hits.
  enemyHp: (zone, floor) => Math.round(playerAtk(zone) * (floor >= 5 ? 8 : 3.2 + 0.4 * (floor - 1))),
  // 17%..21% of the player's starting max HP, rising with floor.
  enemyAtk: (zone, floor) => Math.max(1, Math.round(playerHp(zone) * (0.16 + 0.01 * floor))),
  timeLimitSec: (zone) => (zone >= 5 ? 25 : 20),
  floorsPerZone: 5,
  startLevelBonusPerZone: LV_BONUS,
  comboBonus: 0.1, comboCap: 2.0,
  wrongNoteWeight: 3, wrongNoteClearAfter: 2,
};
