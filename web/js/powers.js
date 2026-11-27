// Powers (권능): 10 original legendary items, at most POWER_CAP per run. Pure data (no imports, so items.js can
// register them without an import cycle). Shape: {id, kind: 'power', rarity: 'legendary', active, usesPer, uses,
// name, desc, hooks?}.
//   active: true -> used via run.activatePower (only while a battle question is shown; fixed_fate only needs a
//     live battle); false -> passive, applied automatically by combat.answer / hooks.
//   usesPer: 'battle' (count reset by run.startFloor; one floor = one battle) | 'run' (kept all run) | null (unlimited).
//   uses: allowed uses per scope, or null (unlimited). Spent counts live in run.powerUses[id].
// Activation effects are stored in run.battle.powerFx and consumed by the next combat.answer:
//   stillWorld (2nd full hit on a correct answer), erased (enemy attack evaded + attack lands even if wrong),
//   noTimer (the UI stops the question timer while set: still_world and clear_sight).
// Passive rules live in combat.answer (thousand_fists, fuse_spirit, undying_oath, rewind_hand) or plain hooks
// (golden_guardian: goldMul / slotPairMul, mirror_knight: reflect).
export const POWER_CAP = 2;

const P = (id, name, active, usesPer, uses, desc, hooks) =>
  ({ id, kind: 'power', rarity: 'legendary', active, usesPer, uses, name, desc, ...(hooks ? { hooks } : {}) });

export const POWERS = [
  P('still_world', '정지된 세계', true, 'battle', 1,
    '이번 문제의 제한시간이 멈추고, 정답을 맞히면 공격이 한 번 더 들어간다. 전투마다 1회.'),
  P('erased_seconds', '삭제된 5초', true, 'battle', 1,
    '다음 한 번의 답에서 적의 공격을 모두 피하고, 틀려도 내 공격이 들어간다. 전투마다 1회.'),
  P('rewind_hand', '되감는 시계바늘', false, 'run', 1,
    '쓰러지는 순간 이번 전투를 시작할 때의 체력으로 되돌아간다. 런마다 1회.'),
  P('golden_guardian', '황금 수호령', false, null, null,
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
];

const BY_ID = new Map(POWERS.map(p => [p.id, p]));
export const getPower = (id) => BY_ID.get(id);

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
