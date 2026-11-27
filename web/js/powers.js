// Powers (권능): 10 original legendary items, at most POWER_CAP per run. Pure data (no imports, so items.js can
// register them without an import cycle). Shape: {id, kind: 'power', rarity: 'legendary', active, usesPer, uses,
// name, desc, hooks?}.
//   active: true -> used via run.activatePower (only while a battle question is shown; fixed_fate only needs a
//     live battle); false -> passive, applied automatically by combat.answer / hooks.
//   usesPer: 'battle' (count reset by run.startFloor; one floor = one battle) | 'run' (kept all run) | null (unlimited).
//   uses: allowed uses per scope, or null (unlimited). Spent counts live in run.powerUses[id].
// Activation effects are stored in run.battle.powerFx and consumed by the next combat.answer:
//   hush (2nd full hit on a correct answer), erased (enemy attack evaded + attack lands even if wrong),
//   noTimer (the UI stops the question timer while set: eternal_hush and clear_sight).
// Passive rules live in combat.answer (thousand_fists, fuse_spirit, undying_oath, rewind_hand, zeus_bolt,
// athena_aegis, prometheus_fire, hades_pact) or plain hooks (golden_spirit: goldMul / slotPairMul, mirror_knight:
// reflect, hermes_wings: timeMul / damageMul, artemis_hunt: damageMul, midas_touch: goldMul / priceMul).
// Greek actives: medusa_gaze sets battle.petrifyTurns; poseidon_wave / pandora_box resolve in run.activatePower.
export const POWER_CAP = 2;

const P = (id, name, active, usesPer, uses, desc, hooks) =>
  ({ id, kind: 'power', rarity: 'legendary', active, usesPer, uses, name, desc, ...(hooks ? { hooks } : {}) });

// Greek power numbers (combat.js / run.js read these; the descriptions below are built from them).
// Tuned with the balance simulator (task 4): see .superpowers/sdd/2026-11-27-potential-greek-monsters/task-4-report.md.
export const ZEUS_BOLT_MUL = 0.25;    // bolt = round(atk × ZEUS_BOLT_MUL) after the main hit on a correct answer
export const AEGIS_EVERY = 3;         // every 3rd incoming hit blocked (after AEGIS_EVERY − 1 hits taken)
export const HERMES_TIME_MUL = 1.4;
export const HERMES_FAST_MUL = 1.2;   // correct with ctx.answerFrac ≤ 0.5
export const PETRIFY_TURNS = 2;
export const ARTEMIS_BOSS_MUL = 1.4;
export const POSEIDON_ATK_MUL = 2;
export const HADES_HP_FRAC = 0.5;     // revive at ceil(maxHp × HADES_HP_FRAC) ...
export const HADES_MAXHP_MUL = 0.8;   // ... then maxHp = round(maxHp × HADES_MAXHP_MUL) for the rest of the run
export const BURN_MAX = 3;
export const BURN_ATK_MUL = 0.12;     // per stack per answer: round(atk × BURN_ATK_MUL)
export const MIDAS_GOLD_MUL = 1.6;
export const MIDAS_PRICE_MUL = 0.85;
// Pandora's box outcomes [id, probability] (rolled with the run rng, in this order):
//   kill  25%: normal enemy dies (normal kill flow); boss loses round(PANDORA_BOSS_FRAC × maxHp) (killed if that empties it)
//   heal  25%: hp = maxHp
//   gold  25%: gold += max(gold, killGold) (×2, never a dud on an empty purse)
//   curse 25%: hp −round(PANDORA_CURSE_FRAC × maxHp), never below 1
// 75% of outcomes help (a kill alone is worth a whole floor), the curse cannot kill: clearly positive EV.
export const PANDORA_ODDS = [['kill', 0.25], ['heal', 0.25], ['gold', 0.25], ['curse', 0.25]];
export const PANDORA_BOSS_FRAC = 0.4;
export const PANDORA_CURSE_FRAC = 0.2;
const pct = (x) => `${Math.round(x * 100)}%`;

export const POWERS = [
  P('eternal_hush', '영겁의 정적', true, 'battle', 1,
    '이번 문제의 제한시간이 멈추고, 정답을 맞히면 공격이 한 번 더 들어간다. 전투마다 1회.'),
  P('void_moment', '공백의 순간', true, 'battle', 1,
    '다음 한 번의 답에서 적의 공격을 모두 피하고, 틀려도 내 공격이 들어간다. 전투마다 1회.'),
  P('rewind_hand', '되감는 시계바늘', false, 'run', 1,
    '쓰러지는 순간 이번 전투를 시작할 때의 체력으로 되돌아간다. 런마다 1회.'),
  P('golden_spirit', '황금 정령', false, null, null,
    '얻는 골드 ×2, 슬롯머신 2개 일치 배당 ×1.5.', { goldMul: () => 2, slotPairMul: () => 1.5 }),
  P('thousand_fists', '천 개의 주먹', false, null, null,
    '정답마다 콤보 5당 1번씩 추가 타격이 들어간다(각각 그 정답 데미지의 30%).'),
  P('clear_sight', '투시의 눈', true, 'battle', 1,
    '오답 보기 2개를 지우고, 이번 문제의 제한시간을 없앤다. 전투마다 1회.'),
  P('mirror_knight', '거울 기사', false, null, null,
    '받은 피해의 50%를 적에게 되돌려준다.', { reflect: () => 0.5 }),
  P('fuse_spirit', '시한폭탄 정령', false, null, null,
    '틀릴 때마다 폭탄을 하나 설치한다(최대 3개). 다음 정답 때 폭탄 하나당 공격력×3으로 터진다.'),
  P('fixed_fate', '운명 고정', true, 'run', 1,
    '지금 싸우는 적을 즉시 쓰러뜨린다. 보스는 최대 체력의 50% 피해. 런마다 1회.'),
  P('undying_oath', '불사의 맹세', false, 'battle', 1,
    '전투마다 1회, 체력이 1 아래로 떨어지지 않는다.'),
  // ---- Greek powers (그리스 신화) ----
  P('zeus_bolt', '제우스의 벼락', false, null, null,
    `정답마다 벼락이 한 번 더 떨어진다(공격력의 ${pct(ZEUS_BOLT_MUL)}).`),
  P('athena_aegis', '아테나의 방패', false, null, null,
    `전투 중 공격을 ${AEGIS_EVERY - 1}번 맞을 때마다, 그다음 공격 1번을 완전히 막는다.`),
  P('hermes_wings', '헤르메스의 날개', false, null, null,
    `제한시간 +${pct(HERMES_TIME_MUL - 1)}. 제한시간의 절반 안에 맞히면 데미지 ×${HERMES_FAST_MUL}.`,
    { timeMul: () => HERMES_TIME_MUL, damageMul: (c = {}) => (c.correct && Number.isFinite(c.answerFrac) && c.answerFrac <= 0.5 ? HERMES_FAST_MUL : 1) }),
  P('medusa_gaze', '메두사의 시선', true, 'battle', 1,
    `적을 ${PETRIFY_TURNS}턴 동안 돌로 만든다. 그동안 적은 공격하지 못한다. 전투마다 1회.`),
  P('artemis_hunt', '아르테미스의 사냥', false, null, null,
    `보스에게 주는 데미지 ×${ARTEMIS_BOSS_MUL}.`, { damageMul: (c = {}) => (c.enemy && c.enemy.boss ? ARTEMIS_BOSS_MUL : 1) }),
  P('poseidon_wave', '포세이돈의 해일', true, 'battle', 1,
    `해일을 일으켜 적에게 즉시 공격력×${POSEIDON_ATK_MUL} 피해를 준다. 전투마다 1회.`),
  P('hades_pact', '하데스의 계약', false, 'run', 1,
    `쓰러지는 순간 체력 ${pct(HADES_HP_FRAC)}로 되살아난다. 대신 이번 런 동안 최대 체력이 ${pct(1 - HADES_MAXHP_MUL)} 줄어든다. 런마다 1회.`),
  P('prometheus_fire', '프로메테우스의 불', false, null, null,
    `틀릴 때마다 적에게 화상을 1겹 입힌다(최대 ${BURN_MAX}겹). 답할 때마다 화상 1겹당 공격력의 ${pct(BURN_ATK_MUL)} 피해.`),
  P('midas_touch', '미다스의 손', false, null, null,
    `얻는 골드 ×${MIDAS_GOLD_MUL}, 상인 가격 ×${MIDAS_PRICE_MUL}.`, { goldMul: () => MIDAS_GOLD_MUL, priceMul: () => MIDAS_PRICE_MUL }),
  P('pandora_box', '판도라의 상자', true, 'run', 2,
    `상자를 연다: 적 즉사(보스는 최대 체력 ${pct(PANDORA_BOSS_FRAC)} 피해) / 체력 전부 회복 / 골드 2배 / 꽝(체력 ${pct(PANDORA_CURSE_FRAC)} 피해). 런마다 2회.`),
];

export const GREEK_POWER_IDS = ['zeus_bolt', 'athena_aegis', 'hermes_wings', 'medusa_gaze', 'artemis_hunt',
  'poseidon_wave', 'hades_pact', 'prometheus_fire', 'midas_touch', 'pandora_box'];


const BY_ID = new Map(POWERS.map(p => [p.id, p]));
export const getPower = (id) => BY_ID.get(id);

// Merchant price multiplier from owned powers' priceMul hooks (midas_touch); shop.merchantPrice and
// potential.awakenCost multiply it with the character's priceMul.
export const powerPriceMul = (powerIds = []) => (Array.isArray(powerIds) ? powerIds : [])
  .reduce((m, id) => { const p = BY_ID.get(id); return m * (p && p.hooks && p.hooks.priceMul ? p.hooks.priceMul() : 1); }, 1);

// Uses left for power `id` given run.powerUses (Infinity when unlimited, 0 for unknown ids).
export function powerUsesLeft(id, powerUses = {}) {
  const p = BY_ID.get(id);
  if (!p) return 0;
  if (p.uses === null) return Infinity;
  const used = Number.isInteger((powerUses || {})[id]) ? powerUses[id] : 0;
  return Math.max(0, p.uses - used);
}

// run.powerUses with every battle-scoped count removed (called when a new battle starts).
export function resetBattleUses(powerUses = {}) {
  return Object.fromEntries(Object.entries(powerUses || {}).filter(([id]) => !(BY_ID.get(id) && BY_ID.get(id).usesPer === 'battle')));
}
