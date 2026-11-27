// Slot machine at the merchant. The spin is resolved and SAVED by main.js before this screen animates it;
// the reels only replay the stored merchant.lastSpin, so leaving or reloading mid-spin changes nothing.
// Entering the screen shows the last result statically and never spins by itself.
import { getPower, POWER_CAP } from '../powers.js';
import { SYMBOLS, PAYOUTS, JACKPOT_MUL, BET_FRACTIONS, betFor, canSpin, evaluate, pairMulOf } from '../slots.js';
import { spriteEl, spriteKeyForSymbol, spriteKeyForPower, spriteURL } from '../sprites/index.js';
import { h } from '../uikit.js';

export const SYMBOL_NAME = { cherry: '체리', bell: '종', diamond: '다이아', star: '별', seven: '세븐', guardian: '정령' };
export const SPIN_MS = 1200; // last reel stops here; the reels stop staggered at 50% / 75% / 100%
// After a spin the bets stay locked at least this long, also under reduced motion (no animation), so a
// double-tap on a bet can never place two bets.
export const SPIN_LOCK_MS = 400;
export const spinLocked = (slot, now) => !!slot && (!!slot.animating || (Number(slot.lockUntil) || 0) > now);
const REASON = { spins: '이번 방문에는 더 돌릴 수 없어요 (남은 0회)', gold: '걸 골드가 없어요' };

const symEl = (sym, scale = 5) => spriteEl(spriteKeyForSymbol(sym), { scale, className: 'sp-sym', label: SYMBOL_NAME[sym] });

// Rapidly swap each reel's image, then stop on the stored result one reel at a time.
function animate(reels, result, done) {
  const imgs = reels.map(r => r.querySelectorAll('img'));
  const stops = [SPIN_MS * 0.5, SPIN_MS * 0.75, SPIN_MS];
  const t0 = performance.now();
  let n = 0;
  const step = () => {
    if (!reels[0].isConnected) return;
    const t = performance.now() - t0;
    n += 1;
    reels.forEach((r, i) => {
      if (r.classList.contains('is-stopped')) return;
      if (t >= stops[i]) {
        r.classList.remove('is-spinning');
        r.classList.add('is-stopped');
        r.replaceChildren(symEl(result[i]));
        return;
      }
      const sym = SYMBOLS[(n * 7 + i * 3) % SYMBOLS.length];
      imgs[i].forEach(img => { img.src = spriteURL(spriteKeyForSymbol(sym), 'idle', 0); });
    });
    if (t >= SPIN_MS) { done(); return; }
    setTimeout(step, 70);
  };
  setTimeout(step, 70);
}

function resultBanner(spin, owned) {
  const { kind } = evaluate(spin.reels);
  const net = spin.payout - spin.bet;
  if (spin.power && getPower(spin.power)) {
    const p = getPower(spin.power);
    const key = spriteKeyForPower(p.id);
    return h('div', { class: 'slot-result is-jackpot is-power', role: 'status' },
      key ? h('div', { class: 'jackpot-spirit', 'aria-hidden': 'true' }, spriteEl(key, { scale: 4 })) : null,
      h('div', { class: 'sr-title' }, '✨ 잭팟! ✨'),
      h('div', { class: 'sr-main' }, `권능 획득: ${p.name}`),
      h('p', { class: 'sr-desc' }, p.desc),
      h('p', { class: 'sr-sub' }, `건 골드 ${spin.bet}`));
  }
  const title = kind === 'jackpot' ? '✨ 잭팟! ✨' : kind === 'triple' ? '🎉 3개 일치!' : kind === 'pair' ? '2개 일치!' : '꽝…';
  const sub = kind === 'jackpot' && owned >= POWER_CAP ? '권능이 가득 차 골드로 받았다' : null;
  return h('div', { class: `slot-result is-${kind}`, role: 'status' },
    h('div', { class: 'sr-title' }, title),
    h('div', { class: `sr-main ${net >= 0 ? 'is-plus' : 'is-minus'}` }, net >= 0 ? `💰 +${net}` : `💰 −${-net}`),
    h('p', { class: 'sr-sub' }, `건 골드 ${spin.bet} → 받은 골드 ${spin.payout}`, sub ? ` · ${sub}` : ''));
}

export function render(root, state, actions) {
  const run = state.run;
  const m = run.merchant || { spinsLeft: 0, lastSpin: null };
  const gold = run.gold || 0;
  const animating = !!(state.slot && state.slot.animating);
  const locked = spinLocked(state.slot, Date.now());
  const last = m.lastSpin && Array.isArray(m.lastSpin.reels) && m.lastSpin.reels.length === 3 ? m.lastSpin : null;
  const why = canSpin(run);
  // While animating, the gold shown is the amount before the payout (bet already taken).
  const shownGold = animating && last ? gold - last.payout : gold;

  const reels = [0, 1, 2].map(i => h('div', { class: `reel ${animating ? 'is-spinning' : ''} ${!last ? 'is-empty' : ''}` },
    symEl(last ? last.reels[i] : ['seven', 'guardian', 'seven'][i])));

  const bets = BET_FRACTIONS.map((f, i) => h('button', {
    class: 'btn btn-bet', disabled: locked || why !== null, onclick: () => actions.spin(f),
    'aria-label': `골드 ${betFor(gold, f)} 걸고 돌리기`,
  },
  h('span', { class: 'bet-pct' }, h('kbd', {}, String(i + 1)), ` ${Math.round(f * 100)}%`),
  h('span', { class: 'bet-amt' }, `💰 ${gold >= 1 ? betFor(gold, f) : 0}`)));

  // Pair payouts include the holder's slotPairMul hooks (golden_spirit ×1.5), as slots.spin pays them.
  const pairMul = pairMulOf(run);
  const fmt = (n) => String(Math.round(n * 100) / 100);
  const pays = SYMBOLS.filter(s => s !== 'guardian').map(s => h('tr', {},
    h('td', {}, h('span', { class: 'pay-syms' }, [0, 1, 2].map(() => symEl(s, 1)))),
    h('td', {}, `×${PAYOUTS.triple[s]}`),
    h('td', { class: pairMul !== 1 ? 'is-boosted' : '' }, `×${fmt(PAYOUTS.pair[s] * pairMul)}`)));
  const table = h('details', { class: 'pay-table', open: true },
    h('summary', {}, '배당표'),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '그림'), h('th', {}, '3개'), h('th', {}, '2개'))),
      h('tbody', {}, pays,
        h('tr', { class: 'pay-jackpot' },
          h('td', {}, h('span', { class: 'pay-syms' }, [0, 1, 2].map(() => symEl('guardian', 1)))),
          h('td', { colspan: '2' }, `권능 1개 (가득 차면 ×${JACKPOT_MUL})`)))),
    h('p', { class: 'note' }, '배당은 건 골드를 포함한 금액입니다. 정령 2개는 배당이 없어요.',
      pairMul !== 1 ? ` 2개 일치 배당 ×${fmt(pairMul)} 적용됨 (권능).` : ''));

  const banner = h('div', { class: 'slot-banner', 'aria-live': 'polite' },
    !animating && last ? resultBanner(last, (run.powers || []).length)
      : h('div', { class: 'slot-result is-idle' }, h('div', { class: 'sr-title' }, animating ? '돌아가는 중…' : '얼마를 걸까요?')));

  root.append(h('div', { class: 'screen slots-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: actions.closeSlots, 'aria-label': '상인에게 돌아가기' }, '← 상인'),
      h('h2', {}, '🎰 정령 슬롯'),
      h('button', { class: 'btn btn-ghost btn-small hud-leave', onclick: actions.leaveToTitle, title: '타이틀로 (자동 저장됨)', 'aria-label': '나가기 (자동 저장됨)' }, '⏸', h('span', { class: 'hide-sm' }, ' 나가기'))),
    h('div', { class: 'gold-banner' },
      h('span', {}, '보유 골드'),
      h('strong', {}, `💰 ${shownGold}`),
      h('span', { class: 'spins-left' }, `남은 ${m.spinsLeft}회`)),
    h('section', { class: 'machine', 'aria-label': '슬롯 머신' },
      h('div', { class: 'reels' }, reels),
      banner),
    h('div', { class: 'bet-row' }, bets),
    why && !animating && REASON[why] ? h('p', { class: 'rc-block slot-why' }, REASON[why]) : null,
    table,
    h('button', { class: 'btn btn-full', onclick: actions.closeSlots }, '상인에게 돌아가기')));

  if (locked && !animating) { // reduced motion: re-enable the bets once the lock has passed
    const slot = state.slot;
    setTimeout(() => { if (state.slot === slot && root.isConnected) actions.slotDone(); }, Math.max(0, slot.lockUntil - Date.now()) + 10);
  }
  if (animating && last) {
    const spinId = state.slot.id;
    animate(reels, last.reels, () => { if (state.slot && state.slot.id === spinId) actions.slotDone(); });
  }

  actions.setKeys((e) => {
    const n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    if (n) { if (!spinLocked(state.slot, Date.now()) && why === null) actions.spin(BET_FRACTIONS[Number(n[1]) - 1]); return true; }
    if (e.key === 'Escape') { actions.closeSlots(); return true; }
    return false;
  });
}
