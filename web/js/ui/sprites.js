// Debug gallery (?debug=sprites): every sprite at x3, idle animating; characters also show the attack frame.
// Sections: characters (female row, then the male human heroes), evolutions (one row per non-human: stage 1 -> 2 -> 3), monsters, bosses, power spirits (incl. Greek), slot symbols, items.
// Optional &scale=N to inspect pixels, &only=key1,key2 to show just those sprites.
import { h } from '../uikit.js';
import { CHARACTERS, HUMAN_CLASSES } from '../characters.js';
import { MONSTERS, BOSSES } from '../combat.js';
import { POWERS } from '../powers.js';
import { SYMBOLS } from '../slots.js';
import { SPRITES, spriteEl, spriteKeyForEnemy, spriteKeyForPower, spriteKeyForSymbol } from '../sprites/index.js';

const params = new URLSearchParams(location.search);
const only = params.get('only') ? params.get('only').split(',') : null;
const ITEM_NAMES = { item_awaken_stone: '각성석' };
// Evolution lines (stage 1 = the base character sprite; keys `${id}_2`, `${id}_3` from sprites/evolutions.js).
export const EVOLUTION_ROWS = [
  ['skeleton', '해골 기사', '해골 왕'],
  ['slime_hero', '큰 슬라임 기사', '왕관 슬라임'],
  ['robot', '강화 안드로이드', '메카'],
];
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
      h('div', { class: 'gallery-grid' }, Object.values(CHARACTERS).map(c => card(c.id, c.name, scale, true))),
      h('div', { class: 'gallery-grid' }, HUMAN_CLASSES.map(id => card(`${id}_m`, `${CHARACTERS[id].name} ♂`, scale, true)))),
    h('section', { class: 'panel' }, h('h3', { class: 'sec-title' }, '진화 — 1단계 → 2단계 → 3단계'),
      EVOLUTION_ROWS.map(([id, n2, n3]) => h('div', { class: 'gallery-grid', 'data-evolution': id },
        card(id, `${CHARACTERS[id].name} (1단계)`, scale, true),
        card(`${id}_2`, `${n2} (2단계)`, scale, true),
        card(`${id}_3`, `${n3} (3단계)`, scale, true)))),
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
