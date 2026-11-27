// Weapon potential (잠재능력) display shared by battle / reward / merchant / awaken screens.
// Grade colours come from CSS classes g-rare | g-epic | g-unique | g-legendary (style.css "potential").
import { GRADE_NAMES, lineText, isTripleResonance } from '../potential.js';
import { h } from '../uikit.js';

export const RESONANCE_LABEL = '삼중 공명';

// "에픽 잠재" (or "" for none).
export const potentialName = (p) => (p ? `${GRADE_NAMES[p.grade] || p.grade} 잠재` : '');

// One-line text: "에픽 잠재 — 공격력 +8% · 제한시간 +8% · 골드 +10% (삼중 공명)".
export function potentialText(p) {
  if (!p) return '';
  return `${potentialName(p)} — ${p.lines.map(lineText).join(' · ')}${isTripleResonance(p) ? ` (✨ ${RESONANCE_LABEL})` : ''}`;
}

// The grade pill: "◆ 에픽".
export const gradePill = (p, extra = '') => h('span', { class: `pot-pill g-${p.grade} ${extra}` }, '◆ ', GRADE_NAMES[p.grade] || p.grade);

export const resonanceBadge = () => h('span', { class: 'pot-res', title: '레전드리 + 공격력 3줄: 공격력 대폭 상승' }, `✨ ${RESONANCE_LABEL}`);

// Block: grade pill (+ resonance badge) and the 3 lines, each coloured by its own grade.
// opts.compact: smaller type (cards); opts.label: text before the pill (default "잠재").
export function potentialBlock(p, { compact = false, label = '잠재', className = '' } = {}) {
  if (!p) return null;
  const res = isTripleResonance(p);
  return h('div', { class: `pot g-${p.grade} ${compact ? 'is-compact' : ''} ${res ? 'is-resonance' : ''} ${className}`, 'aria-label': potentialText(p) },
    h('div', { class: 'pot-head' }, label ? h('span', { class: 'pot-label' }, label) : null, gradePill(p), res ? resonanceBadge() : null),
    h('ul', { class: 'pot-lines' }, p.lines.map((l, i) => h('li', { class: `pot-line g-${l.grade}`, style: { '--i': String(i) } }, lineText(l)))));
}

// Warning when a replacement would drop the equipped weapon's potential (null when there is none).
export const potentialLossText = (p) => (p ? `현재 무기의 ${potentialName(p)}가 사라집니다` : null);
