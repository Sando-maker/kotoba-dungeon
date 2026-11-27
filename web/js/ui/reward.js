import { B } from '../balance.js';
import { getItem } from '../items.js';
import { floorHealAmount, floorHealPct, ownedItems, TOOL_CAP } from '../run.js';
import { h, zoneLabel, KIND_ICON, KIND_NAME } from '../uikit.js';

export function render(root, state, actions) {
  const run = state.run;
  const offers = (run.pendingRewards || []).map(getItem).filter(Boolean);
  const boss = run.floor === B.floorsPerZone;
  const ownedCount = (id) => (run.tools || []).filter(x => x === id).length;
  const owned = ownedItems(run);
  const slotOf = (it) => (['weapon', 'armor', 'accessory'].includes(it.kind) && run.equip && run.equip[it.kind] ? getItem(run.equip[it.kind]) : null);

  const cards = h('div', { class: 'reward-grid' }, offers.map((it, i) =>
    h('button', { class: `reward-card k-${it.kind} ${it.rarity === 'rare' ? 'is-rare' : ''}`, onclick: () => actions.chooseReward(it.id) },
      h('span', { class: 'rc-top' },
        h('span', { class: 'rc-kind' }, KIND_ICON[it.kind], ' ', KIND_NAME[it.kind]),
        it.rarity === 'rare' ? h('span', { class: 'tag tag-gold' }, '희귀') : null),
      h('span', { class: 'rc-icon', 'aria-hidden': 'true' }, KIND_ICON[it.kind]),
      h('span', { class: 'rc-name' }, it.name),
      h('span', { class: 'rc-desc' }, it.desc),
      it.kind === 'tool' && ownedCount(it.id) ? h('span', { class: 'rc-owned' }, `보유 ${ownedCount(it.id)}개`) : null,
      slotOf(it) ? h('span', { class: 'rc-owned' }, `교체: ${slotOf(it).name}`) : null,
      h('kbd', { class: 'rc-key' }, String(i + 1)))));

  const nextText = run.floor < B.floorsPerZone
    ? `다음: ${run.floor + 1}층${run.floor + 1 === B.floorsPerZone ? ' (보스)' : ''}`
    : (run.zone >= 7 ? '마지막 보스를 쓰러뜨렸다!' : `다음: ${zoneLabel(run.zone + 1)}`);

  root.append(h('div', { class: 'screen reward-screen' },
    h('header', { class: 'reward-head' },
      h('div', { class: 'reward-burst', 'aria-hidden': 'true' }, boss ? '👑' : '🎁'),
      h('h2', {}, boss ? `${zoneLabel(run.zone)} 클리어!` : `${run.floor}층 돌파!`),
      h('p', { class: 'note' }, `보상을 하나 고르세요 · ${nextText}`),
      h('p', { class: 'reward-status' }, `❤️ ${run.player.hp} / ${run.player.maxHp} · Lv ${run.level} · 💰 ${run.gold || 0}`),
      boss && run.zone >= 7 ? null : h('p', { class: 'reward-heal' }, `💚 다음 층으로 가며 체력 ${Math.round(floorHealPct(owned) * 100)}% 회복`,
        floorHealAmount(run.player, owned) > 0 ? ` (+${floorHealAmount(run.player, owned)})` : ' (이미 가득)')),
    cards,
    h('button', { class: 'btn btn-ghost btn-full', onclick: () => actions.chooseReward(null) }, '건너뛰기'),
    owned.length || (run.tools || []).length ? h('section', { class: 'inventory' },
      h('h3', { class: 'sec-title' }, '가진 것'),
      h('div', { class: 'passive-row' }, owned.map(it => h('span', { class: `passive ${it.rarity === 'rare' ? 'rare' : ''}`, title: it.desc }, KIND_ICON[it.kind], ' ', it.name))),
      (run.tools || []).length ? h('p', { class: 'note' }, `${KIND_ICON.tool} 도구 ${run.tools.length}/${TOOL_CAP}: ${run.tools.map(id => (getItem(id) || { name: id }).name).join(', ')}`) : null) : null));

  actions.setKeys((e) => {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
    if (n !== undefined && offers[n]) { actions.chooseReward(offers[n].id); return true; }
    return false;
  });
}
