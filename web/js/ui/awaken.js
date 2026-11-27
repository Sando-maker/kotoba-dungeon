// Awakening stone (각성석) at the merchant. The roll is resolved and SAVED by main.js (potential.awaken) before this
// screen animates it; the animation only replays merchant.lastAwaken, so leaving or reloading mid-animation changes
// nothing. Entering the screen shows the last result statically and never awakens by itself.
import { getItem } from '../items.js';
import { weaponOf } from '../run.js';
import { awakenCost, canAwaken, isTripleResonance, GRADE_NAMES, GRADE_UP_P, RESONANCE_MUL, LINE_TYPES } from '../potential.js';
import { spriteEl } from '../sprites/index.js';
import { h, KIND_ICON } from '../uikit.js';
import { potentialBlock, RESONANCE_LABEL } from './potential_view.js';

export const AWAKEN_MS = 1600; // shimmer ~1.2 s, lines revealed one by one, then the result
// After an awakening the button stays locked at least this long, also under reduced motion (no animation),
// so a double-tap can never awaken twice.
export const AWAKEN_LOCK_MS = 400;
export const awakenLocked = (awk, now) => !!awk && (!!awk.animating || (Number(awk.lockUntil) || 0) > now);

// What a reroll would throw away when it is worth a second tap (triple resonance or a legendary potential), else null.
export function awakenLossText(p) {
  if (isTripleResonance(p)) return `${RESONANCE_LABEL}이 사라집니다`;
  if (p && p.grade === 'legendary') return '레전드리 잠재 3줄이 다시 뽑힙니다';
  return null;
}

const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
const RES_TOTAL = Math.round((1 + LINE_TYPES.atk_pct.values[3]) ** 3 * RESONANCE_MUL * 10) / 10;

function resultBanner(la) {
  if (la.resonance) {
    return h('div', { class: 'awk-result is-resonance', role: 'status' },
      h('div', { class: 'awk-r-title' }, `✨ ${RESONANCE_LABEL}! ✨`),
      h('p', { class: 'awk-r-sub' }, `공격력 3줄이 공명한다 — 데미지 약 ×${RES_TOTAL}`));
  }
  if (la.gradeUp && la.before) {
    return h('div', { class: `awk-result is-gradeup g-${la.after.grade}`, role: 'status' },
      h('div', { class: 'awk-r-title' }, '⬆ 등급 상승!'),
      h('p', { class: 'awk-r-sub' }, `${GRADE_NAMES[la.before.grade]} → ${GRADE_NAMES[la.after.grade]}`));
  }
  return h('div', { class: 'awk-result', role: 'status' },
    h('div', { class: 'awk-r-title' }, la.before ? '잠재가 새로 바뀌었다' : '잠재가 깨어났다!'),
    h('p', { class: 'awk-r-sub' }, la.before ? `${GRADE_NAMES[la.after.grade]} 등급 유지` : `${GRADE_NAMES[la.after.grade]} 잠재 획득`));
}

export function render(root, state, actions) {
  const run = state.run;
  const w = weaponOf(run);
  const it = w ? getItem(w.id) : null;
  const m = run.merchant || {};
  const awk = state.awk;
  const animating = !!(awk && awk.animating);
  const locked = awakenLocked(awk, Date.now());
  const cost = awakenCost(run);
  const why = canAwaken(run);
  // The stored result belongs to the weapon only while it still carries that potential.
  const la = m.lastAwaken && w && same(m.lastAwaken.after, w.potential) ? m.lastAwaken : null;
  const loss = w ? awakenLossText(w.potential) : null;
  const confirming = !!loss && !!state.confirmPick && state.confirmPick.screen === 'awaken';

  let body;
  if (la) {
    body = h('div', { class: `awk-compare ${animating ? 'is-rolling' : 'is-static'} ${animating && la.gradeUp ? 'fx-gradeup' : ''} ${animating && la.resonance ? 'fx-resonance' : ''}` },
      h('div', { class: 'awk-before' },
        la.before ? potentialBlock(la.before, { compact: true, label: '이전' }) : h('p', { class: 'note' }, '이전: 잠재 없음')),
      h('div', { class: 'awk-arrow', 'aria-hidden': 'true' }, '▼'),
      potentialBlock(la.after, { label: '각성 결과', className: 'awk-after' }),
      h('div', { class: 'awk-banner' }, resultBanner(la)));
  } else {
    body = h('div', { class: 'awk-compare is-static' },
      w && w.potential ? potentialBlock(w.potential, { label: '현재 잠재', className: 'awk-after' })
        : h('p', { class: 'awk-none' }, w ? '아직 잠재가 없다. 각성하면 레어 잠재가 깨어난다.' : '장착한 무기가 없다.'));
  }

  const up = Object.entries(GRADE_UP_P).map(([g, p]) => {
    const next = Object.keys(GRADE_NAMES)[Object.keys(GRADE_NAMES).indexOf(g) + 1];
    return `${GRADE_NAMES[g]}→${GRADE_NAMES[next]} ${Math.round(p * 100)}%`;
  }).join(' · ');

  const btn = h('button', {
    class: `btn btn-primary btn-big btn-awaken ${confirming ? 'is-confirm' : ''}`, disabled: locked || why !== null, onclick: actions.awaken,
    'aria-label': `골드 ${cost}로 ${la ? '다시 ' : ''}각성${confirming ? ' (확인)' : ''}`,
  },
  h('span', { class: 'btn-main' }, confirming ? '💎 그래도 각성' : (la ? '💎 다시 각성' : '💎 각성!')),
  h('span', { class: 'btn-sub' }, `💰 ${cost} `, h('kbd', {}, 'A')));

  root.append(h('div', { class: 'screen awaken-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: actions.closeAwaken, 'aria-label': '상인에게 돌아가기' }, '← 상인'),
      h('h2', {}, '💎 각성석'),
      h('button', { class: 'btn btn-ghost btn-small hud-leave', onclick: actions.leaveToTitle, title: '타이틀로 (자동 저장됨)', 'aria-label': '나가기 (자동 저장됨)' }, '⏸', h('span', { class: 'hide-sm' }, ' 나가기'))),
    h('div', { class: 'gold-banner' },
      h('span', {}, '보유 골드'),
      h('strong', { 'aria-live': 'polite' }, `💰 ${run.gold || 0}`)),
    h('section', { class: `awk-stage ${animating ? 'is-rolling' : ''}`, 'aria-label': '각성', 'aria-busy': animating ? 'true' : 'false' },
      h('div', { class: 'awk-weapon' },
        h('span', { class: 'awk-stone', 'aria-hidden': 'true' }, spriteEl('item_awaken_stone', { scale: 4 })),
        h('div', {},
          h('div', { class: 'awk-wname' }, KIND_ICON.weapon, ' ', it ? it.name : '무기 없음'),
          it ? h('p', { class: 'note' }, it.desc) : null)),
      body),
    btn,
    confirming ? h('div', { class: 'awk-confirm', role: 'alert' },
      h('p', { class: 'rc-confirm' }, `⚠️ ${loss}. 한 번 더 누르면 다시 뽑습니다.`),
      h('button', { class: 'btn btn-ghost', onclick: actions.cancelPick }, '취소')) : null,
    why && !animating ? h('p', { class: 'rc-block awk-why' }, why) : null,
    h('p', { class: 'note awk-rules' }, '잠재가 있으면 등급 상승을 판정한 뒤 3줄을 모두 다시 뽑는다. ',
      `등급 상승: ${up}. 이번 방문에서 쓸 때마다 가격이 오른다.`),
    h('button', { class: 'btn btn-full', onclick: actions.closeAwaken }, '상인으로')));

  if (locked && !animating) { // reduced motion: re-enable the button once the lock has passed
    setTimeout(() => { if (state.awk === awk && root.isConnected) actions.awakenDone(awk.id); }, Math.max(0, awk.lockUntil - Date.now()) + 10);
  }
  if (animating) {
    const id = awk.id;
    setTimeout(() => { if (state.awk && state.awk.id === id) actions.awakenDone(id); }, AWAKEN_MS);
  }

  actions.setKeys((e) => {
    if (e.code === 'KeyA') { if (!awakenLocked(state.awk, Date.now()) && canAwaken(state.run) === null) actions.awaken(); return true; }
    if (e.key === 'Escape') { if (confirming) actions.cancelPick(); else actions.closeAwaken(); return true; }
    return false;
  });
}
