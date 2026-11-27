import { B } from './balance.js';

// Optional fields (defaulted by withDefaults): goldMul — multiplies every gold gain (1 = none).
const DEFAULTS = { goldMul: 1 };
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
};

export const CHARACTERS = Object.fromEntries(Object.entries(LIST).map(([k, c]) => [k, withDefaults(c)]));
