import { B } from './balance.js';

// Optional fields (defaulted by withDefaults, all neutral):
//   goldMul — multiplies every gold gain; priceMul — merchant price multiplier (shop.merchantPrice);
//   typeMul — {questionType: mul} on correct-answer damage (combat.answer);
//   barrierPerBattle — the first N damage instances of each battle are negated (battle.barriersUsed);
//   firstWrongDodge — the enemy attack after the first wrong/timeout of each battle misses (battle.dodgeUsed);
//   firstStrikeMul — damage multiplier when the first question of a battle is answered correctly (battle.turns === 0).
const DEFAULTS = { goldMul: 1, priceMul: 1, typeMul: {}, barrierPerBattle: 0, firstWrongDodge: false, firstStrikeMul: 1 };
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
    desc: '체력이 낮지만 콤보 데미지가 크고, 한 번 부활한다(최대 체력 50%).',
    hpMul: 0.67, timeMul: 1, hintsPerFloor: 0, revives: 1,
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
    desc: '체력 ×0.8. 한자 문제(쓰기·음독·훈독·사자성어) 정답 데미지 ×1.5. 전투마다 첫 피해를 마력 방벽이 막는다.',
    hpMul: 0.8, timeMul: 1, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    typeMul: { writing: 1.5, kanji_on: 1.5, kanji_kun: 1.5, yoji: 1.5 }, barrierPerBattle: 1,
  },
  rogue: {
    id: 'rogue', name: '도적',
    desc: '얻는 골드 +50%, 상인 가격 −15%. 전투마다 첫 오답의 공격을 피한다.',
    hpMul: 1, timeMul: 1, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    goldMul: 1.5, priceMul: 0.85, firstWrongDodge: true,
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
