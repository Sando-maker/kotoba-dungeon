import { B } from '../balance.js';
import { getItem } from '../items.js';
import { floorHealAmount, floorHealPct, ownedItems, hookItems, equipId, weaponOf, TOOL_CAP, POWER_CAP, SLOTS } from '../run.js';
import { potentialBlock, potentialLossText, gradePill, potentialText } from './potential_view.js';
import { spriteEl, spriteKeyForPower } from '../sprites/index.js';
import { h, zoneLabel, KIND_ICON, KIND_NAME } from '../uikit.js';

// Why a reward card cannot be taken (null = it can). Shared with main.js's guard via the same rules.
export function rewardBlock(run, it) {
  if (it.kind === 'tool' && (run.tools || []).length >= TOOL_CAP) return `도구 가방이 가득 찼어요 (${TOOL_CAP}/${TOOL_CAP})`;
  if (it.kind === 'power' && (run.powers || []).length >= POWER_CAP) return `권능은 ${POWER_CAP}개까지 가질 수 있어요`;
  return null;
}
// The item a slot card would replace, or null.
export const replacedBy = (run, it) => (SLOTS.includes(it.kind) && equipId(run, it.kind) ? getItem(equipId(run, it.kind)) : null);

const RARITY_TAG = { rare: ['tag-gold', '희귀'], legendary: ['tag-legend', '전설'] };

export function render(root, state, actions) {
  const run = state.run;
  const offers = (run.pendingRewards || []).map(getItem).filter(Boolean);
  const boss = run.floor === B.floorsPerZone;
  const ownedCount = (id) => (run.tools || []).filter(x => x === id).length;
  const owned = ownedItems(run);
  const hooked = hookItems(run);
  const confirmId = state.confirmPick && state.confirmPick.screen === 'reward' ? state.confirmPick.id : null;
  const curPot = weaponOf(run) ? weaponOf(run).potential : null;

  const cards = h('div', { class: 'reward-grid' }, offers.map((it, i) => {
    const block = rewardBlock(run, it);
    const old = replacedBy(run, it);
    const confirming = confirmId === it.id;
    const legend = it.rarity === 'legendary';
    const tag = RARITY_TAG[it.rarity];
    const spriteKey = legend ? spriteKeyForPower(it.id) : null;
    const pot = it.kind === 'weapon' ? (run.pendingPotentials || {})[it.id] || null : null;
    const loss = it.kind === 'weapon' && old ? potentialLossText(curPot) : null;
    return h('button', {
      class: `reward-card k-${it.kind} ${it.rarity === 'rare' ? 'is-rare' : ''} ${legend ? 'is-legendary' : ''} ${confirming ? 'is-confirm' : ''} ${pot ? `has-pot g-${pot.grade}` : ''}`,
      disabled: !!block, onclick: () => actions.chooseReward(it.id),
    },
    h('span', { class: 'rc-top' },
      h('span', { class: 'rc-kind' }, KIND_ICON[it.kind], ' ', KIND_NAME[it.kind]),
      tag ? h('span', { class: `tag ${tag[0]}` }, tag[1]) : null),
    spriteKey ? h('span', { class: 'rc-icon rc-spirit', 'aria-hidden': 'true' }, spriteEl(spriteKey, { scale: 2 }))
      : h('span', { class: 'rc-icon', 'aria-hidden': 'true' }, KIND_ICON[it.kind]),
    h('span', { class: 'rc-name' }, it.name),
    h('span', { class: 'rc-desc' }, it.desc),
    pot ? potentialBlock(pot, { compact: true, className: 'rc-pot' }) : null,
    legend ? h('span', { class: 'rc-owned rc-legend-note' }, `권능 ${(run.powers || []).length}/${POWER_CAP} · 등 뒤에 정령이 깃든다`) : null,
    it.kind === 'tool' && ownedCount(it.id) ? h('span', { class: 'rc-owned' }, `보유 ${ownedCount(it.id)}개`) : null,
    old ? h('span', { class: 'rc-swap' }, `장착 교체: 현재 ${old.name} → 새 ${it.name}`) : null,
    confirming ? h('span', { class: 'rc-confirm', role: 'status' }, loss ? `${loss}. 한 번 더 누르면 교체합니다` : '한 번 더 누르면 교체합니다') : null,
    block ? h('span', { class: 'rc-block' }, block) : null,
    h('kbd', { class: 'rc-key' }, String(i + 1)));
  }));

  const nextText = run.floor < B.floorsPerZone
    ? `다음: ${run.floor === B.merchantFloor ? '🧳 상인 → ' : ''}${run.floor + 1}층${run.floor + 1 === B.floorsPerZone ? ' (보스)' : ''}`
    : (run.zone >= 7 ? '마지막 보스를 쓰러뜨렸다!' : `다음: ${zoneLabel(run.zone + 1)}`);

  const equipped = SLOTS.map(s => (equipId(run, s) ? getItem(equipId(run, s)) : null)).filter(Boolean);
  const others = owned.filter(it => !SLOTS.includes(it.kind));

  root.append(h('div', { class: 'screen reward-screen' },
    h('header', { class: 'reward-head' },
      h('div', { class: 'reward-burst', 'aria-hidden': 'true' }, boss ? '👑' : '🎁'),
      h('h2', {}, boss ? `${zoneLabel(run.zone)} 클리어!` : `${run.floor}층 돌파!`),
      h('p', { class: 'note' }, `보상을 하나 고르세요 · ${nextText}`),
      h('p', { class: 'reward-status' }, `❤️ ${run.player.hp} / ${run.player.maxHp} · Lv ${run.level} · 💰 ${run.gold || 0}`),
      boss && run.zone >= 7 ? null : h('p', { class: 'reward-heal' }, `💚 다음 층으로 가며 체력 ${Math.round(floorHealPct(hooked, run.difficulty) * 100)}% 회복`,
        floorHealAmount(run.player, hooked, run.difficulty) > 0 ? ` (+${floorHealAmount(run.player, hooked, run.difficulty)})` : ' (이미 가득)')),
    cards,
    confirmId ? h('button', { class: 'btn btn-full', onclick: actions.cancelPick }, '교체 취소') : null,
    h('button', { class: 'btn btn-ghost btn-full', onclick: () => actions.chooseReward(null) }, '건너뛰기'),
    owned.length || (run.tools || []).length ? h('section', { class: 'inventory' },
      h('h3', { class: 'sec-title' }, '가진 것'),
      h('div', { class: 'passive-row' },
        equipped.map(it => (it.kind === 'weapon' && curPot
          ? h('span', { class: `passive pot-chip g-${curPot.grade}`, title: `${it.desc} · ${potentialText(curPot)}` }, KIND_ICON[it.kind], ' ', it.name, ' ', gradePill(curPot, 'is-mini'))
          : h('span', { class: `passive ${it.rarity === 'rare' ? 'rare' : ''}`, title: it.desc }, KIND_ICON[it.kind], ' ', it.name))),
        others.map(it => h('span', { class: `passive ${it.rarity === 'rare' ? 'rare' : ''} ${it.rarity === 'legendary' ? 'legend' : ''}`, title: it.desc }, KIND_ICON[it.kind], ' ', it.name))),
      (run.tools || []).length ? h('p', { class: 'note' }, `${KIND_ICON.tool} 도구 ${run.tools.length}/${TOOL_CAP}: ${run.tools.map(id => (getItem(id) || { name: id }).name).join(', ')}`) : null) : null));

  actions.setKeys((e) => {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
    if (n !== undefined && offers[n] && !rewardBlock(run, offers[n])) { actions.chooseReward(offers[n].id); return true; }
    if (e.key === 'Escape' && confirmId) { actions.cancelPick(); return true; }
    return false;
  });
}
