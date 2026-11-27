// UI for gold / equipment / powers / merchant / slots (render-only checks; game logic is tested elsewhere).
import { test, assert, assertEq } from './harness.js';
import { h } from '../js/uikit.js';
import { spriteEl } from '../js/sprites/index.js';
import * as fx from '../js/fx.js';
import { POWERS as ALL_POWERS, GREEK_POWER_IDS } from '../js/powers.js';
// Greek spirits (and their fx) are drawn in a later task; until then only the original powers are checked here.
const POWERS = ALL_POWERS.filter(p => !GREEK_POWER_IDS.includes(p.id));
import { newRun, startFloor, afterBattle, chooseReward, addItem, activatePower, TOOL_CAP } from '../js/run.js';
import { defaultMeta } from '../js/meta.js';
import { B } from '../js/balance.js';
import * as battle from '../js/ui/battle.js';
import * as merchant from '../js/ui/merchant.js';
import * as slots from '../js/ui/slots.js';
import { PAYOUTS } from '../js/slots.js';
import * as reward from '../js/ui/reward.js';

const noop = () => {};
function fakeClock() {
  let now = 0, id = 0;
  const q = new Map();
  return {
    set(fn, ms) { q.set(++id, { t: now + Math.max(0, ms), fn }); return id; },
    clear(i) { q.delete(i); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let best = null;
        for (const [k, v] of q) if (v.t <= end && (!best || v.t < q.get(best).t)) best = k;
        if (best === null) break;
        const v = q.get(best); q.delete(best); now = v.t; v.fn();
      }
      now = end;
    },
    get pending() { return q.size; },
  };
}
function withStage(reduced, fn) {
  const clock = fakeClock();
  fx.setScheduler(clock);
  fx.setReducedMotion(reduced);
  const stage = h('section', { class: 'arena' },
    h('div', { class: 'fighter player' }, h('div', { class: 'fx-body', 'data-fx': 'player' }, spriteEl('rogue', { scale: 2 }))),
    h('div', { class: 'fighter enemy' }, h('div', { class: 'fx-body', 'data-fx': 'enemy' }, spriteEl('slime', { scale: 2 }))));
  document.body.append(stage);
  try { fn(stage, clock); } finally { fx.cancelAll(stage); stage.remove(); fx.setScheduler(null); fx.setReducedMotion(null); }
}
const transient = (stage) => stage.querySelectorAll('.fx-node').length;

test('fx: every active power plays a spirit + name inside the kill window and cleans up', () => {
  for (const p of POWERS.filter(x => x.active)) {
    for (const reduced of [false, true]) {
      withStage(reduced, (stage, clock) => {
        const dur = fx.playPower(stage, p.id, { name: p.name, damage: 30, killed: p.id === 'fixed_fate' });
        assert(dur > 0 && dur <= 1100, `${p.id} duration ${dur}`);
        assert(stage.querySelector('[data-fx=player] .fx-spirit .sprite'), `${p.id} spirit`);
        assert(stage.textContent.includes(p.name), `${p.id} name`);
        clock.advance(dur);
        assertEq(transient(stage), 0, `${p.id} nodes left`);
        assertEq(clock.pending, 0, `${p.id} timers left`);
      });
    }
  }
});

test('fx: answer extras show stacked labels (dodge, barrier, rewind, hits, bombs, reflect) within 820 ms', () => {
  withStage(false, (stage, clock) => {
    const res = { correct: true, hits: [10, 12], extraHits: 2, bombDamage: 40, reflected: 0 };
    const dur = fx.playAnswerExtras(stage, res, { powers: ['thousand_fists'] });
    assert(dur > 0 && dur <= 820);
    clock.advance(310);
    const t = stage.querySelector('[data-fx=enemy]').textContent;
    assert(t.includes('2연격!') && t.includes('+2연타!') && t.includes('💣 -40'), t);
    assertEq(stage.querySelectorAll('.fx-spirit').length, 1, 'one spirit for the owned power');
    clock.advance(dur);
    assertEq(transient(stage), 0);
  });
  withStage(true, (stage) => {
    fx.playAnswerExtras(stage, { correct: false, dodged: true, barrier: false, rewound: true, reflected: 5 }, { powers: [] });
    const p = stage.querySelector('[data-fx=player]').textContent;
    assert(p.includes('회피!') && p.includes('되감기!'), p);
    assert(stage.querySelector('[data-fx=enemy]').textContent.includes('반사 -5'));
    assertEq(stage.querySelectorAll('.fx-spirit').length, 0, 'no spirit for a power not owned');
  });
  assertEq(fx.answerExtras({ correct: true, hits: [5] }), [], 'plain answers add nothing');
  assertEq(fx.answerExtras({ barrier: true }).map(x => x[1]), ['방벽!']);
});

// ---- battle render ----
const item = { id: 't:1', type: 'reading', prompt: '水', answer: 'みず', gloss: 'water' };
function battleRun(powers = [], extra = {}) {
  let r = newRun('adventurer', 0, defaultMeta(), 7);
  r = startFloor({ ...r, gold: 57 });
  for (const id of ['iron_sword', 'leather_armor', 'hourglass', 'potion', ...powers]) r = addItem(r, id);
  r = { ...r, battle: { ...r.battle, question: { itemId: item.id, choices: ['みず', 'ひ', 'き', 'つち'], answerIndex: 0 } }, ...extra };
  return r;
}
const bState = (run, ui = {}) => ({
  debug: true, run, zones: { 0: { items: [item] } }, meta: { wrongNotes: {} },
  ui: { phase: 'ask', deadline: Date.now() + 10000, limitMs: 10000, feedback: null, toast: null, ...ui },
});
const bActions = (o = {}) => ({ setKeys: noop, answer: noop, advance: noop, useHint: noop, useTool: noop, leaveBattle: noop, usePower: noop, ...o });

test('battle: HUD gold, equipment chips with descriptions, power button with uses and P, passive badge', () => {
  const root = h('div');
  const used = [];
  let keys = null;
  battle.render(root, bState(battleRun(['eternal_hush', 'mirror_knight'])), bActions({ usePower: (id) => used.push(id), setKeys: (f) => { keys = f; } }));
  assert(root.querySelector('.hud-gold').textContent.includes('57'), 'gold');
  const chips = [...root.querySelectorAll('.equip-chip')].map(c => c.textContent);
  assert(chips.some(c => c.includes('철검')) && chips.some(c => c.includes('가죽 갑옷')) && chips.some(c => c.includes('장신구 없음')), chips.join('|'));
  const info = root.querySelector('.equip-info');
  assert(info.hidden, 'description hidden at first');
  root.querySelector('.equip-chip').click();
  assert(!info.hidden && info.textContent.includes('데미지'), 'tap shows the description');
  const btn = root.querySelector('.btn-power');
  assert(btn && !btn.disabled && btn.textContent.includes('1/1') && btn.querySelector('kbd'), 'active power button');
  assert(root.querySelector('.power-badge').textContent.includes('거울 기사'), 'passive badge');
  btn.click();
  assert(keys({ code: 'KeyP', key: 'p' }) === true);
  assertEq(used, ['eternal_hush', 'eternal_hush']);
});

test('battle: a spent power is disabled; pending noTimer freezes the timer and shows a badge; bombs show on the enemy', () => {
  const r = activatePower(battleRun(['eternal_hush', 'fuse_spirit']), 'eternal_hush');
  const run = { ...r, battle: { ...r.battle, bombs: 2 } };
  const root = h('div');
  battle.render(root, bState(run), bActions());
  assert(root.querySelector('.btn-power').disabled, 'no uses left');
  assert(root.querySelector('.btn-power').textContent.includes('0/1'));
  assert(root.querySelector('.timer.frozen'), 'timer frozen');
  assert(root.querySelector('.timer-secs').textContent.includes('시간 정지'));
  assert(root.querySelector('.tag-power'), 'pending badge');
  assert(root.querySelector('.enemy .tag-bomb').textContent.includes('2'), 'bomb badge');
});

test('battle: powerkill phase locks choices and offers the reward button', () => {
  const run = activatePower(battleRun(['fixed_fate']), 'fixed_fate');
  assertEq(run.status, 'reward');
  const root = h('div');
  let adv = 0;
  battle.render(root, bState(run, { phase: 'powerkill' }), bActions({ advance: () => { adv += 1; } }));
  assert([...root.querySelectorAll('.choice')].every(c => c.disabled), 'choices locked');
  assert(root.querySelector('.fighter.enemy.dead'));
  root.querySelector('.btn-continue').click();
  assertEq(adv, 1);
});

// ---- merchant / slots ----
function merchantRun(char = 'adventurer', gold = 500) {
  let r = startFloor({ ...newRun(char, 1, defaultMeta(), 11), floor: B.merchantFloor });
  r = addItem(r, 'iron_sword');
  return chooseReward({ ...afterBattle(r, true), gold }, null);
}

test('merchant: 5 stock cards with prices, buy buttons, sold state, reasons, slot + next buttons', () => {
  const run = merchantRun();
  assertEq(run.status, 'merchant');
  const bought = run.merchant.stock[0];
  const poor = { ...run, gold: 0, merchant: { ...run.merchant, sold: [bought] } };
  const calls = [];
  const a = { setKeys: noop, shopBuy: (id) => calls.push(id), openSlots: () => calls.push('slots'), leaveShop: () => calls.push('leave'), cancelPick: noop };
  let root = h('div');
  merchant.render(root, { run }, a);
  assertEq(root.querySelectorAll('.shop-card').length, 5);
  assert(root.querySelector('.gold-banner').textContent.includes('500'));
  root.querySelector('.sc-buy').click();
  assertEq(calls, [bought]);
  assert(root.querySelector('.btn-slots').textContent.includes(`남은 ${run.merchant.spinsLeft}회`));
  root = h('div');
  merchant.render(root, { run: poor }, a);
  assert(root.querySelector('.shop-card.is-sold'), 'sold card');
  assert([...root.querySelectorAll('.sc-buy')].every(b => b.disabled), 'no gold: disabled');
  assert(root.textContent.includes('골드가 모자라요'));
  // rogue: discounted price shows the struck-through base price
  root = h('div');
  merchant.render(root, { run: merchantRun('rogue') }, a);
  assert(root.querySelector('.sc-base'), 'base price struck through');
});

test('merchant: equipment replacement asks for a confirmation tap', () => {
  const run = merchantRun();
  const slotId = run.merchant.stock[0]; // stock[0..2] are equipment
  const root = h('div');
  merchant.render(root, { run, confirmPick: { screen: 'merchant', id: slotId } }, { setKeys: noop, shopBuy: noop, openSlots: noop, leaveShop: noop, cancelPick: noop });
  assert(root.querySelector('.shop-card.is-confirm'), 'confirming card');
  assert(root.querySelector('.sc-cancel'), 'cancel button');
});

test('slots: shows the stored last spin statically, never spins on render; bets disabled when out of spins', () => {
  const run = merchantRun();
  const spun = { ...run, merchant: { ...run.merchant, spinsLeft: 0, lastSpin: { reels: ['seven', 'seven', 'cherry'], bet: 50, payout: 100, power: null } } };
  let spins = 0;
  const a = { setKeys: noop, spin: () => { spins += 1; }, closeSlots: noop, slotDone: noop };
  let root = h('div');
  slots.render(root, { run: spun, slot: null }, a);
  assertEq(spins, 0, 'no auto spin');
  assertEq([...root.querySelectorAll('.reel .sprite')].map(s => s.dataset.sprite), ['slot_seven', 'slot_seven', 'slot_cherry']);
  assert(root.querySelector('.slot-result.is-pair').textContent.includes('+50'));
  assert([...root.querySelectorAll('.btn-bet')].every(b => b.disabled));
  assert(root.textContent.includes('남은 0회'));
  // jackpot with a power: spirit reveal + name
  const jp = { ...run, powers: ['clear_sight'], merchant: { ...run.merchant, lastSpin: { reels: ['guardian', 'guardian', 'guardian'], bet: 50, payout: 0, power: 'clear_sight' } } };
  root = h('div');
  slots.render(root, { run: jp, slot: null }, a);
  assert(root.querySelector('.jackpot-spirit .sprite[data-sprite=power_clear_sight]'));
  assert(root.textContent.includes('권능 획득: 투시의 눈'));
  // fresh visit: bets enabled with gold amounts
  root = h('div');
  slots.render(root, { run, slot: null }, a);
  const bets = [...root.querySelectorAll('.btn-bet')];
  assertEq(bets.length, 3);
  assert(bets.every(b => !b.disabled) && bets[2].textContent.includes('250'));
  bets[0].click();
  assertEq(spins, 1);
});

test('slots: the pay table shows the golden_spirit boosted pair payouts only when owned', () => {
  const run = merchantRun();
  const a = { setKeys: noop, spin: noop, closeSlots: noop, slotDone: noop, leaveToTitle: noop };
  const pairCells = (r) => { const root = h('div'); slots.render(root, { run: r, slot: null }, a); return [...root.querySelectorAll('.pay-table tbody tr:not(.pay-jackpot) td:nth-child(3)')]; };
  const base = pairCells(run);
  assertEq(base.map(td => td.textContent), Object.keys(PAYOUTS.pair).map(s => `×${PAYOUTS.pair[s]}`));
  assert(base.every(td => !td.classList.contains('is-boosted')));
  const boosted = pairCells(addItem(run, 'golden_spirit'));
  assertEq(boosted.map(td => td.textContent), Object.keys(PAYOUTS.pair).map(s => `×${Math.round(PAYOUTS.pair[s] * 1.5 * 100) / 100}`));
  assert(boosted.every(td => td.classList.contains('is-boosted')));
});
test('merchant and slots have the ⏸ 나가기 (back to title) control', () => {
  const run = merchantRun();
  let left = 0;
  const leave = () => { left += 1; };
  let root = h('div');
  merchant.render(root, { run }, { setKeys: noop, shopBuy: noop, openSlots: noop, leaveShop: noop, cancelPick: noop, leaveToTitle: leave });
  root.querySelector('.hud-leave').click();
  root = h('div');
  slots.render(root, { run, slot: null }, { setKeys: noop, spin: noop, closeSlots: noop, slotDone: noop, leaveToTitle: leave });
  assert(root.querySelector('.hud-leave').getAttribute('aria-label').includes('나가기'));
  root.querySelector('.hud-leave').click();
  assertEq(left, 2);
});

// ---- reward ----
test('reward: legendary card has the special frame and spirit; tool card disabled when the bag is full; replacement shown', () => {
  let r = battleRun();
  r = afterBattle({ ...r, battle: { ...r.battle } }, true);
  for (let i = 0; i < TOOL_CAP; i++) r = addItem(r, 'bandage');
  r = { ...r, pendingRewards: ['fixed_fate', 'herb', 'chain_armor'] };
  const root = h('div');
  const picked = [];
  reward.render(root, { run: r }, { setKeys: noop, chooseReward: (id) => picked.push(id), cancelPick: noop });
  const cards = root.querySelectorAll('.reward-card');
  assert(cards[0].classList.contains('is-legendary') && cards[0].querySelector('.sprite[data-sprite=power_fixed_fate]'));
  assert(cards[1].disabled && cards[1].textContent.includes('가득'), 'tools full');
  assert(cards[2].textContent.includes('장착 교체: 현재 가죽 갑옷 → 새 사슬 갑옷'));
});

// ---- fix round 1 ----
import { confirmStep, CONFIRM_GAP_MS } from '../js/uikit.js';
test('slots: under reduced motion a second tap right after a spin is locked out (no double bet)', () => {
  fx.setReducedMotion(true);
  try {
    const run = merchantRun();
    const spun = { ...run, merchant: { ...run.merchant, lastSpin: { reels: ['bell', 'star', 'cherry'], bet: 50, payout: 0, power: null } } };
    let spins = 0;
    let keys = null;
    const a = { setKeys: (f) => { keys = f; }, spin: () => { spins += 1; }, closeSlots: noop, slotDone: noop };
    // what main.js sets after a spin: not animating (reduced motion), but locked for SPIN_LOCK_MS
    const slot = { animating: !fx.prefersReducedMotion(), id: 1, lockUntil: Date.now() + slots.SPIN_LOCK_MS };
    assertEq(slot.animating, false);
    assert(slots.spinLocked(slot, Date.now()), 'locked right after the spin');
    assert(!slots.spinLocked(slot, slot.lockUntil + 1), 'unlocked afterwards');
    const root = h('div');
    slots.render(root, { run: spun, slot }, a);
    const bets = [...root.querySelectorAll('.btn-bet')];
    assert(bets.every(b => b.disabled), 'bets disabled during the lock');
    bets[0].click();
    keys({ code: 'Digit1', key: '1' });
    assertEq(spins, 0, 'second tap / key ignored');
    assert(root.querySelector('.slot-result.is-none'), 'result shown at once');
    root.remove();
  } finally { fx.setReducedMotion(null); }
});

test('confirmStep: first tap asks, a double-tap waits, a later tap goes; another item asks again', () => {
  assertEq(confirmStep(null, 'merchant', 'a', 1000), 'ask');
  const pick = { screen: 'merchant', id: 'a', at: 1000 };
  assertEq(confirmStep(pick, 'merchant', 'a', 1000 + CONFIRM_GAP_MS - 1), 'wait');
  assertEq(confirmStep(pick, 'merchant', 'a', 1000 + CONFIRM_GAP_MS), 'go');
  assertEq(confirmStep(pick, 'merchant', 'b', 5000), 'ask');
  assertEq(confirmStep(pick, 'reward', 'a', 5000), 'ask');
});
