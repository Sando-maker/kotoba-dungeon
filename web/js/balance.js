// Player base stats; enemy scaling below is derived from them.
const BASE = { baseHp: 30, baseAtk: 10, hpPerLevel: 5, atkPerLevel: 2, startLevelBonusPerZone: 3 };
// Player at zone start: level = 1 + zone*startLevelBonusPerZone.
const startLevel = (zone) => 1 + zone * BASE.startLevelBonusPerZone;
const playerAtk = (zone) => BASE.baseAtk + (startLevel(zone) - 1) * BASE.atkPerLevel;
const playerHp = (zone) => BASE.baseHp + (startLevel(zone) - 1) * BASE.hpPerLevel;

export const B = {
  ...BASE,
  expToNext: (lv) => 10 * lv,
  expPerCorrect: (zone) => 2 + zone,
  questionsPerEnemy: [3, 5],
  // Normal floors 1-4: 3.2..4.4 player hits to kill; floor 5 boss: 8 hits.
  enemyHp: (zone, floor) => Math.round(playerAtk(zone) * (floor >= 5 ? 8 : 3.2 + 0.4 * (floor - 1))),
  // 22%..26% of the player's starting max HP, rising with floor (was 17%..21%; raised with gear/merchant so a
  // 70%-accuracy run rarely clears — see .superpowers/sdd/2026-11-27-merchant-slots-powers/final-fix-report.md).
  enemyAtk: (zone, floor) => Math.max(1, Math.round(playerHp(zone) * (0.21 + 0.01 * floor))),
  timeLimitSec: (zone) => (zone >= 5 ? 25 : 20),
  floorsPerZone: 5,
  floorHealPct: 0.15, // healed when leaving a floor's reward screen
  // Gold per kill: round((boss ? 24 : 10 + 2×floor) × (1 + 0.5 × zone)).
  // Floors 1-3 pay 42 × (1 + 0.5z) = 2.1 commons at the floor-3 merchant; a whole zone pays 84 × (1 + 0.5z) ≈ 4.2 commons.
  goldPerKill: (zone, floor, boss) => Math.round((boss ? 24 : 10 + 2 * floor) * (1 + 0.5 * zone)),
  merchantFloor: 3, // the merchant appears after this floor's reward (then floor merchantFloor + 1)
  merchantSpins: 3, // slot spins per merchant visit, plus extraSpins hooks
  comboBonus: 0.1, comboCap: 2.0,
  wrongNoteChance: 0.25, wrongNoteClearAfter: 2,
};
