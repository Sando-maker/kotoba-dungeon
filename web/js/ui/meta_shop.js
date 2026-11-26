import { META_UNLOCKS } from '../meta.js';
import { h, ZONES } from '../uikit.js';

const ICON = { start_potion: '🧪', hp_plus: '❤️', atk_plus: '💪', start_weapon: '🗡️', start_eraser: '🧽' };

export function render(root, state, actions) {
  const { meta } = state;
  const list = h('div', { class: 'shop-list' }, META_UNLOCKS.map(u => {
    const owned = meta.unlocks.includes(u.id);
    const afford = meta.points >= u.cost;
    return h('div', { class: `shop-item ${owned ? 'is-owned' : ''}` },
      h('span', { class: 'shop-icon', 'aria-hidden': 'true' }, ICON[u.id] || '🔮'),
      h('div', { class: 'shop-body' }, h('strong', {}, u.name), h('span', {}, u.desc)),
      h('button', { class: `btn ${owned ? '' : (afford ? 'btn-primary' : '')}`, disabled: owned || !afford, onclick: () => actions.buy(u.id) },
        owned ? '보유 중' : `${u.cost} P`));
  }));
  const cleared = meta.clearedZones.slice().sort((a, b) => a - b).map(z => ZONES[z].short);
  root.append(h('div', { class: 'screen shop-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: () => actions.go('title') }, '← 뒤로'),
      h('h2', {}, '영구 강화')),
    h('div', { class: 'points-banner' }, h('span', {}, '보유 포인트'), h('strong', {}, `${meta.points} P`)),
    h('p', { class: 'note' }, '한 판에서 얻은 경험치만큼 포인트가 쌓입니다. 강화는 모든 다음 판에 적용됩니다.'),
    list,
    h('dl', { class: 'stats-strip' },
      h('div', {}, h('dt', {}, '누적 경험치'), h('dd', {}, String(meta.totalExp))),
      h('div', {}, h('dt', {}, '클리어한 구역'), h('dd', {}, cleared.length ? cleared.join(', ') : '없음')),
      h('div', {}, h('dt', {}, '오답노트'), h('dd', {}, `${Object.keys(meta.wrongNotes).length}문제`)))));
  actions.setKeys((e) => { if (e.key === 'Escape') { actions.go('title'); return true; } return false; });
}
