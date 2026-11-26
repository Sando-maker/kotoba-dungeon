// Debug gallery (?debug=sprites): every sprite at x3, idle animating; characters also show the attack frame.
// Optional &scale=N to inspect pixels, &only=key1,key2 to show just those sprites.
import { h } from '../uikit.js';
import { CHARACTERS } from '../characters.js';
import { MONSTERS, BOSSES } from '../combat.js';
import { SPRITES, spriteEl, spriteKeyForCharacter, spriteKeyForEnemy } from '../sprites/index.js';

const params = new URLSearchParams(location.search);
const only = params.get('only') ? params.get('only').split(',') : null;

function card(key, name, scale, withAttack) {
  if (only && !only.includes(key)) return null;
  const s = SPRITES[key];
  return h('figure', { class: 'gallery-card' },
    h('div', { class: 'gallery-sprites' },
      spriteEl(key, { scale, label: name, className: only ? 'gallery-f1' : '' }),
      only ? spriteEl(key, { scale, label: name, className: 'gallery-f2' }) : null,
      withAttack ? spriteEl(key, { scale, frame: 'attack', label: `${name} 공격` }) : null),
    h('figcaption', {}, h('b', {}, name), h('span', { class: 'gallery-meta' }, `${key} · ${s.w}×${s.h}`)));
}

export function render(root, state, actions) {
  const scale = Math.max(1, Math.min(8, Number(params.get('scale')) || 3));
  const enemies = (pools) => pools.flat().map(([name, emoji]) => {
    const key = spriteKeyForEnemy(name);
    return key ? card(key, name, scale, false) : h('figure', { class: 'gallery-card' }, h('div', { class: 'gallery-sprites' }, emoji), h('figcaption', {}, name));
  });
  root.append(h('div', { class: 'screen gallery-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: () => actions.go('title') }, '← 뒤로'),
      h('h2', {}, `도트 갤러리 (×${scale})`)),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '캐릭터 — 대기 · 공격'),
      h('div', { class: 'gallery-grid' }, Object.values(CHARACTERS).map(c => card(spriteKeyForCharacter(c.id), c.name, scale, true)))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '몬스터'),
      h('div', { class: 'gallery-grid' }, enemies(MONSTERS))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '보스'),
      h('div', { class: 'gallery-grid' }, enemies(BOSSES)))));
}
