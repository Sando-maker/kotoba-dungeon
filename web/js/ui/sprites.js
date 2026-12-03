// Debug gallery (?debug=sprites): every sprite at x3, idle animating; characters also show the attack frame.
// Sections: characters, monsters, bosses, power spirits (incl. Greek), slot symbols, items.
// Optional &scale=N to inspect pixels, &only=key1,key2 to show just those sprites.
import { h, CHAR_EMOJI } from '../uikit.js';
import { CHARACTERS } from '../characters.js';
import { MONSTERS, BOSSES } from '../combat.js';
import { POWERS } from '../powers.js';
import { SYMBOLS } from '../slots.js';
import { SPRITES, spriteEl, spriteKeyForEnemy, spriteKeyForPower, spriteKeyForSymbol } from '../sprites/index.js';

const params = new URLSearchParams(location.search);
const only = params.get('only') ? params.get('only').split(',') : null;
const ITEM_NAMES = { item_awaken_stone: '각성석' };
const SYMBOL_NAMES = { cherry: '체리', bell: '종', diamond: '다이아', star: '별', seven: '세븐', guardian: '정령' };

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
      h('div', { class: 'gallery-grid' }, Object.values(CHARACTERS).map(c => (SPRITES[c.id] ? card(c.id, c.name, scale, true) // no art yet: emoji
        : h('figure', { class: 'gallery-card' }, h('div', { class: 'gallery-sprites' }, CHAR_EMOJI[c.id]), h('figcaption', {}, c.name)))))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '몬스터'),
      h('div', { class: 'gallery-grid' }, enemies(MONSTERS))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '보스'),
      h('div', { class: 'gallery-grid' }, enemies(BOSSES))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '정령(권능)'),
      h('div', { class: 'gallery-grid' }, POWERS.map(p => card(spriteKeyForPower(p.id), p.name, scale, false)))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '슬롯 그림'),
      h('div', { class: 'gallery-grid' }, SYMBOLS.map(s => card(spriteKeyForSymbol(s), SYMBOL_NAMES[s] || s, scale, false)))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '아이템'),
      h('div', { class: 'gallery-grid' }, Object.entries(ITEM_NAMES).map(([key, name]) => card(key, name, scale, false))))));
}
