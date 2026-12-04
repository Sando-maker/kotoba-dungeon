import { B } from './balance.js';

// Optional fields (defaulted by withDefaults, all neutral):
//   goldMul — multiplies every gold gain; priceMul — merchant price multiplier (shop.merchantPrice);
//   typeMul — {questionType: mul} on correct-answer damage (combat.answer);
//   barriersPerZone — N damage instances per zone are negated (player.barriersLeft, refilled on entering a zone);
//   dodgesPerZone — N enemy attacks after a wrong/timeout per zone miss (player.dodgesLeft, refilled the same way);
//   firstStrikeMul — damage multiplier when the first question of a battle is answered correctly (battle.turns === 0);
//   atkMul — base attack multiplier (run.js: round((baseAtk + (level−1)×atkPerLevel) × atkMul), at start and on every
//     level-up; flat meta-unlock / item atk is not scaled);
//   extraSpins — extra slot spins per merchant visit (run.js openMerchant);
//   cannonEvery / cannonMul — "대포 사격": a correct answer that brings the combo to a multiple of cannonEvery adds a
//     flat hit of round(atk × cannonMul) (combat.answer, result.cannon); 0 = none;
//   absorbMax / absorbMul — "흡수": each wrong/timeout that actually deals damage adds a stack (battle.absorbStacks,
//     at most absorbMax, per battle); the next correct answer deals × (1 + absorbMul × stacks) and clears them.
// skeleton / robot / slime_hero evolve at Lv 6 and 12 (evolution.js: characterAt adds the stage's overrides; the values
// here are stage 1).
const DEFAULTS = { goldMul: 1, priceMul: 1, typeMul: {}, barriersPerZone: 0, dodgesPerZone: 0, firstStrikeMul: 1,
  atkMul: 1, extraSpins: 0, cannonEvery: 0, cannonMul: 0, absorbMax: 0, absorbMul: 0 };
const withDefaults = (c) => ({ ...DEFAULTS, ...c });

// Insertion order = select-screen order (keys 1–8).
const LIST = {
  adventurer: {
    id: 'adventurer', name: '전사', // id kept from the old 모험가 so saves load
    desc: '균형 잡힌 기본 전사. 층마다 힌트를 1번 쓸 수 있다.',
    hpMul: 1, timeMul: 1, hintsPerFloor: 1, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
  },
  archer: {
    id: 'archer', name: '궁수',
    desc: '전투의 첫 문제를 맞히면 선제 사격으로 데미지 ×2. 제한 시간 ×1.2.',
    hpMul: 1, timeMul: 1.2, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    firstStrikeMul: 2,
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
  pirate: {
    id: 'pirate', name: '해적',
    desc: '체력 ×1.1. 얻는 골드 +30%, 상인 슬롯 기계를 방문마다 1번 더 돌린다. 콤보가 5의 배수가 될 때마다 대포 사격(공격력 50% 추가 피해).',
    hpMul: 1.1, timeMul: 1, hintsPerFloor: 0, revives: 0,
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    goldMul: 1.3, extraSpins: 1, cannonEvery: 5, cannonMul: 0.5, // hpMul 1.1 added for balance (combo 5 is rare)
  },
  skeleton: {
    id: 'skeleton', name: '스켈레톤',
    desc: '체력 ×0.75. 콤보 데미지가 크고, 한 번 부활한다(최대 체력 50%). Lv 6·12에 진화 — 해골 왕(Lv 12)이 되면 부활 +1.',
    hpMul: 0.75, timeMul: 1, hintsPerFloor: 0, revives: 1,
    comboBonus: 0.25, comboCap: 3.0, wrongNoteBonus: 1,
  },
  robot: {
    id: 'robot', name: '안드로이드',
    desc: '학습 회로를 단 안드로이드. 체력 ×0.9. 제한 시간이 1.5배. 오답노트 문제를 맞히면 데미지와 경험치가 2배. Lv 6·12에 진화할 때마다 둘 다 조금씩 오른다.',
    hpMul: 0.9, timeMul: 1.5, hintsPerFloor: 0, revives: 0, // hpMul 1 → 0.9 offsets the evolution bonuses (balance sim)
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 2,
  },
  slime_hero: {
    id: 'slime_hero', name: '슬라임',
    desc: '체력 ×1.25, 공격력 ×0.75. 오답·시간 초과로 피해를 받을 때마다 흡수(최대 3중첩): 다음 정답 데미지 +20%/중첩. Lv 6·12에 진화할 때마다 최대 중첩 +1.',
    hpMul: 1.25, timeMul: 1, hintsPerFloor: 0, revives: 0, // hpMul 1.3 → 1.25 offsets the evolution bonus (balance sim)
    comboBonus: B.comboBonus, comboCap: B.comboCap, wrongNoteBonus: 1,
    atkMul: 0.75, absorbMax: 3, absorbMul: 0.2, // tuned from the spec's 1.4 / 0.8 (balance sim)
  },
};

export const CHARACTERS = Object.fromEntries(Object.entries(LIST).map(([k, c]) => [k, withDefaults(c)]));
export const CHARACTER_ORDER = Object.keys(LIST);
// The five human classes can be played as a girl ('f', the default) or a boy ('m'); purely cosmetic (sprite only).
export const HUMAN_CLASSES = ['adventurer', 'archer', 'mage', 'rogue', 'pirate'];
export const GENDERS = ['f', 'm'];
export const isGender = (g) => g === 'f' || g === 'm';
export const otherGender = (g) => (g === 'm' ? 'f' : 'm');
