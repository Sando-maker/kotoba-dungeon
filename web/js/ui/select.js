import { B } from '../balance.js';
import { CHARACTERS, CHARACTER_ORDER, HUMAN_CLASSES, otherGender } from '../characters.js';
import { META_UNLOCKS } from '../meta.js';
import { characterEl } from '../sprites/index.js';
import { isEvolving, EVOLVE_LEVELS } from '../evolution.js';
import { h, ZONES, CHAR_EMOJI } from '../uikit.js';
import { DIFFICULTIES, DIFFICULTY_ORDER, difficultyOf, nextDifficulty } from '../difficulty.js';

const ORDER = CHARACTER_ORDER; // 전사 궁수 마법사 도적 해적 스켈레톤 안드로이드 슬라임 (keys 1–8)

export function render(root, state, actions) {
  const { meta, sel } = state;
  const genderOf = (id) => (sel.genders || {})[id] || (meta.lastGender || {})[id] || 'f';

  const chars = h('div', { class: 'char-grid', role: 'radiogroup', 'aria-label': '캐릭터' },
    ORDER.map((id, i) => {
      const c = CHARACTERS[id];
      const on = sel.character === id;
      const tags = [];
      if (c.hpMul !== 1) tags.push(`체력 ×${c.hpMul}`);
      if (c.timeMul !== 1) tags.push(`시간 ×${c.timeMul}`);
      if (c.hintsPerFloor) tags.push(`힌트 ${c.hintsPerFloor}/층`);
      if (c.revives) tags.push(`부활 ${c.revives}회`);
      if (c.comboCap !== B.comboCap) tags.push(`콤보 최대 ×${c.comboCap}`);
      if (c.wrongNoteBonus !== 1) tags.push(`오답노트 ×${c.wrongNoteBonus}`);
      if (c.goldMul !== 1) tags.push(`골드 ×${c.goldMul}`);
      if (c.priceMul !== 1) tags.push(`가격 ×${c.priceMul}`);
      if (c.barriersPerZone) tags.push(`마력 방벽 ${c.barriersPerZone}/구역`);
      if (c.dodgesPerZone) tags.push(`회피 ${c.dodgesPerZone}/구역`);
      if (c.firstStrikeMul !== 1) tags.push(`선제 사격 ×${c.firstStrikeMul}`);
      if (c.atkMul !== 1) tags.push(`공격력 ×${c.atkMul}`);
      if (c.extraSpins) tags.push(`슬롯 +${c.extraSpins}회`);
      if (c.cannonEvery) tags.push(`대포 ${c.cannonEvery}콤보마다`);
      if (c.absorbMax) tags.push(`흡수 최대 ${c.absorbMax}`);
      if (isEvolving(id)) tags.push(`Lv ${EVOLVE_LEVELS.join('·')}에 진화`);
      const human = HUMAN_CLASSES.includes(id);
      const g = genderOf(id);
      const card = h('button', { class: `char-card ${on ? 'is-on' : ''}`, role: 'radio', 'aria-checked': on ? 'true' : 'false', onclick: () => actions.selChar(id) },
        h('span', { class: 'char-sprite', 'aria-hidden': 'true' }, characterEl(id, { gender: g, scale: 2, frame: on ? 'attack' : 'idle', className: 'sp-card' })),
        h('span', { class: 'char-name' }, h('kbd', {}, String(i + 1)), ' ', c.name),
        h('span', { class: 'char-desc' }, c.desc),
        h('span', { class: 'tags' }, tags.map(t => h('span', { class: 'tag' }, t))));
      // Buttons can't nest: the ♀/♂ toggle sits under the card inside a wrapper (human classes only).
      return h('div', { class: `char-item ${on ? 'is-sel' : ''}`, 'data-char': id }, card,
        human ? h('div', { class: 'gender-toggle', role: 'group', 'aria-label': `${c.name} 성별` },
          [['f', '♀', '여'], ['m', '♂', '남']].map(([val, sym, ko]) => h('button', {
            class: `gender-btn ${g === val ? 'is-on' : ''}`, type: 'button', 'data-gender': val,
            'aria-pressed': g === val ? 'true' : 'false', 'aria-label': `${c.name} ${ko}`,
            onclick: () => actions.selGender(id, val),
          }, h('span', { 'aria-hidden': 'true' }, sym), ' ', ko))) : null);
    }));

  const zones = h('div', { class: 'zone-list', role: 'radiogroup', 'aria-label': '시작 구역' },
    ZONES.map((zn, z) => {
      const open = meta.unlockedZones.includes(z);
      const on = sel.zone === z;
      const cleared = meta.clearedZones.includes(z);
      return h('button', {
        class: `zone-btn ${on ? 'is-on' : ''} ${open ? '' : 'is-locked'}`, role: 'radio',
        'aria-checked': on ? 'true' : 'false', disabled: !open, onclick: () => actions.selZone(z),
      },
      h('span', { class: 'zone-num' }, open ? String(z) : '🔒'),
      h('span', { class: 'zone-name' }, zn.short, zn.approx ? h('span', { class: 'approx' }, '근사치 범위') : null),
      h('span', { class: 'zone-state' }, cleared ? '✔ 클리어' : (open ? `시작 Lv ${1 + z * B.startLevelBonusPerZone}` : (z === 7 ? '구역 6 클리어 시 해금' : '이전 구역 클리어 시 해금'))));
    }));

  // Difficulty: 3 segmented radio buttons (key D cycles); the selected mode's one-line description sits below.
  const diff = difficultyOf(sel.difficulty || meta.lastDifficulty);
  const diffs = h('div', { class: 'diff-seg', role: 'radiogroup', 'aria-label': '난이도' },
    DIFFICULTY_ORDER.map((id) => {
      const d = DIFFICULTIES[id];
      const on = diff.id === id;
      return h('button', {
        class: `diff-btn diff-${id} ${on ? 'is-on' : ''}`, type: 'button', role: 'radio', 'data-diff': id,
        'aria-checked': on ? 'true' : 'false', title: d.desc, onclick: () => actions.selDifficulty(id),
      }, h('span', { class: 'diff-icon', 'aria-hidden': 'true' }, d.icon), ' ', d.name,
      d.pointsMul !== 1 ? h('span', { class: 'diff-mul' }, `P×${d.pointsMul}`) : null);
    }));
  const diffDesc = h('p', { class: `diff-desc diff-${diff.id}`, 'aria-live': 'polite' }, diff.desc);

  const owned = META_UNLOCKS.filter(u => meta.unlocks.includes(u.id));

  root.append(h('div', { class: 'screen select-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: () => actions.go('title'), 'aria-label': '타이틀로' }, '← 뒤로'),
      h('h2', {}, '탐험 준비')),
    h('section', { class: 'diff-section' }, h('h3', { class: 'sec-title' }, '난이도 ', h('kbd', {}, 'D')), diffs, diffDesc),
    h('section', {}, h('h3', { class: 'sec-title' }, '캐릭터'), chars),
    h('section', {}, h('h3', { class: 'sec-title' }, '시작 구역'), zones,
      h('p', { class: 'note' }, '※ 한자검정 범위는 공식 급수표가 아닌 JIS 수준 기준의 근사치입니다.')),
    owned.length ? h('p', { class: 'note' }, `영구 강화 적용: ${owned.map(u => u.name).join(', ')}`) : null,
    h('div', { class: 'sticky-cta' },
      h('button', { class: 'btn btn-primary btn-big btn-full', onclick: actions.startRun },
        h('span', { class: 'btn-main' }, '던전 입장'),
        h('span', { class: 'btn-sub' }, `${CHAR_EMOJI[sel.character]} ${CHARACTERS[sel.character].name}${HUMAN_CLASSES.includes(sel.character) ? (genderOf(sel.character) === 'm' ? ' ♂' : ' ♀') : ''} · 구역 ${sel.zone} ${ZONES[sel.zone].short} · ${diff.icon} ${diff.name}`)))));

  actions.setKeys((e) => {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    const n = m && Number(m[1]) <= ORDER.length ? Number(m[1]) - 1 : undefined;
    if (n !== undefined) { actions.selChar(ORDER[n]); return true; }
    if ((e.key === 'g' || e.key === 'G') && HUMAN_CLASSES.includes(sel.character)) { actions.selGender(sel.character, otherGender(genderOf(sel.character))); return true; }
    if (e.key === 'd' || e.key === 'D' || e.code === 'KeyD') { actions.selDifficulty(nextDifficulty(diff.id)); return true; }
    if (e.key === 'Enter') { actions.startRun(); return true; }
    if (e.key === 'Escape') { actions.go('title'); return true; }
    return false;
  });
}
