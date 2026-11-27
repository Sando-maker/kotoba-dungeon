import { B } from './balance.js';

// Optional fields (defaulted by withDefaults, all neutral):
//   goldMul — multiplies every gold gain; priceMul — merchant price multiplier (shop.merchantPrice);
//   typeMul — {questionType: mul} on correct-answer damage (combat.answer);
//   barriersPerZone — N damage instances per zone are negated (player.barriersLeft, refilled on entering a zone);
//   dodgesPerZone — N enemy attacks after a wrong/timeout per zone miss (player.dodgesLeft, refilled the same way);
//   firstStrikeMul — damage multiplier when the first question of a battle is answered correctly (battle.turns === 0).
const DEFAULTS = { goldMul: 1, priceMul: 1, typeMul: {}, barriersPerZone: 0, dodgesPerZone: 0, firstStrikeMul: 1 };
const withDefaults = (c) => ({ ...DEFAULTS, ...c });

const LIST = {
  adventurer: {
    id: 'adventurer', name: '모험가',
    desc: '균형 잡힌 기본 캐릭터. 층마다 힌트를 1번 쓸 수 있다.',
    hpMul: 1, timeMul: 1, hintsPerFloor: 1, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
  },
  skeleton: {
    id: 'skeleton', name: '스켈레톤',
    desc: '체력 ×0.75. 콤보 데미지가 크고, 한 번 부활한다(최대 체력 50%).',
    hpMul: 0.75, timeMul: 1, hintsPerFloor: 0, revives: 1,
    comboBonus: 0.25, comboCap: 3.0, wrongNoteBonus: 1,
  },
  robot: {
    id: 'robot', name: '안드로이드',
    desc: '학습 회로를 단 안드로이드. 제한 시간이 1.5배. 오답노트 문제를 맞히면 데미지와 경험치가 2배.',
    hpMul: 1, timeMul: 1.5, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 2,
  },
  mage: {
    id: 'mage', name: '마법사',
    desc: '체력 ×0.8. 한자 문제(쓰기·음독·훈독·사자성어) 정답 데미지 ×1.3. 구역마다 한 번, 피해를 마력 방벽이 막는다.',
    hpMul: 0.8, timeMul: 1, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    typeMul: { writing: 1.3, kanji_on: 1.3, kanji_kun: 1.3, yoji: 1.3 }, barriersPerZone: 1,
  },
  rogue: {
    id: 'rogue', name: '도적',
    desc: '체력 ×0.85. 얻는 골드 +25%, 상인 가격 −10%. 구역마다 한 번, 오답 때 적의 공격을 피한다.',
    hpMul: 0.85, timeMul: 1, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    goldMul: 1.25, priceMul: 0.9, dodgesPerZone: 1,
  },
  archer: {
    id: 'archer', name: '궁수',
    desc: '전투의 첫 문제를 맞히면 선제 사격으로 데미지 ×2. 제한 시간 ×1.2.',
    hpMul: 1, timeMul: 1.2, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    firstStrikeMul: 2,
  },
};

export const CHARACTERS = Object.fromEntries(Object.entries(LIST).map(([k, c]) => [k, withDefaults(c)]));
