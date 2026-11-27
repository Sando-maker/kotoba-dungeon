// UI for weapon potentials, the awakening stone and the Greek powers' effects (render-only checks).
import { test, assert, assertEq } from './harness.js';
import { h } from '../js/uikit.js';
import { spriteEl } from '../js/sprites/index.js';
import * as fx from '../js/fx.js';
import { makeRng } from '../js/rng.js';
import { newRun, startFloor, afterBattle, chooseReward, addItem, weaponOf } from '../js/run.js';
import { defaultMeta } from '../js/meta.js';
import { B } from '../js/balance.js';
import { rollPotential, sanitizePotential, awakenCost, awaken, GRADES } from '../js/potential.js';
import * as battle from '../js/ui/battle.js';
import * as merchant from '../js/ui/merchant.js';
import * as reward from '../js/ui/reward.js';
import * as awakenUi from '../js/ui/awaken.js';
import { potentialBlock, potentialLossText } from '../js/ui/potential_view.js';

const noop = () => {};
const RES = sanitizePotential({ grade: 'legendary', lines: [0, 1, 2].map(() => ({ type: 'atk_pct', grade: 'legendary' })) });
const pot = (grade, seed = 3) => rollPotential(makeRng(seed), grade);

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

// ---- potential block ----
test('potential block: grade class + pill, 3 lines coloured by their own grade, resonance badge', () => {
  const p = pot('epic', 4);
  const el = potentialBlock(p);
  assert(el.classList.contains('g-epic'));
  assert(el.querySelector('.pot-pill').textContent.includes('에픽'));
  const lines = [...el.querySelectorAll('.pot-line')];
  assertEq(lines.length, 3);
  lines.forEach((li, i) => assert(li.classList.contains(`g-${p.lines[i].grade}`), `line ${i} grade class`));
  assert(!el.querySelector('.pot-res'), 'no resonance badge');
  const r = potentialBlock(RES);
  assert(r.classList.contains('is-resonance') && r.querySelector('.pot-res').textContent.includes('삼중 공명'));
  assertEq(potentialBlock(null), null);
  assertEq(potentialLossText(p), '현재 무기의 에픽 잠재가 사라집니다');
  assertEq(potentialLossText(null), null);
});

// ---- battle ----
const item = { id: 't:1', type: 'reading', prompt: '水', answer: 'みず', gloss: 'water' };
function battleRun(powers = [], weaponPot = null, extra = {}) {
  let r = newRun('adventurer', 0, defaultMeta(), 7);
  r = startFloor({ ...r, gold: 57 });
  for (const id of ['leather_armor', ...powers]) r = addItem(r, id);
  r = addItem(r, 'iron_sword', weaponPot);
  return { ...r, battle: { ...r.battle, question: { itemId: item.id, choices: ['みず', 'ひ', 'き', 'つち'], answerIndex: 0 }, ...extra } };
}
const bState = (run, ui = {}) => ({
  debug: true, run, zones: { 0: { items: [item] } }, meta: { wrongNotes: {} },
  ui: { phase: 'ask', deadline: Date.now() + 10000, limitMs: 10000, feedback: null, toast: null, ...ui },
});
const bActions = (o = {}) => ({ setKeys: noop, answer: noop, advance: noop, useHint: noop, useTool: noop, leaveBattle: noop, usePower: noop, ...o });

test('battle: the weapon chip shows its potential grade; a tap lists the 3 lines', () => {
  const p = pot('unique', 5);
  const root = h('div');
  battle.render(root, bState(battleRun([], p)), bActions());
  const chip = root.querySelector('.equip-chip.pot-chip');
  assert(chip && chip.classList.contains('g-unique'), 'weapon chip coloured by grade');
  assert(chip.querySelector('.pot-pill').textContent.includes('유니크'));
  assert(chip.getAttribute('title').includes('유니크 잠재'), 'hover title');
  chip.click();
  const info = root.querySelector('.equip-info');
  assert(!info.hidden && info.querySelectorAll('.pot-line').length === 3, 'details on tap');
  const plain = h('div');
  battle.render(plain, bState(battleRun([], null)), bActions());
  assert(!plain.querySelector('.pot-chip'), 'no potential: plain chip');
  const res = h('div');
  battle.render(res, bState(battleRun([], RES)), bActions());
  assert(res.querySelector('.pot-chip.is-resonance'));
});

test('battle: petrified enemy is greyscale with a 석화 N badge; burn stacks show 🔥N', () => {
  const root = h('div');
  battle.render(root, bState(battleRun(['medusa_gaze', 'prometheus_fire'], null, { petrifyTurns: 2, burnStacks: 3 })), bActions());
  assert(root.querySelector('.fighter.enemy.is-petrified'), 'greyscale class');
  assert(root.querySelector('.enemy .tag-stone').textContent.includes('2'));
  assert(root.querySelector('.enemy .tag-burn').textContent.includes('🔥3'));
  const none = h('div');
  battle.render(none, bState(battleRun([], null)), bActions());
  assert(!none.querySelector('.is-petrified') && !none.querySelector('.tag-stone') && !none.querySelector('.tag-burn'));
});

test('battle: wrong-answer panel names aegis, petrify, burn and the hades max-HP drop; powerkill line per power', () => {
  const run = battleRun([]);
  const fbOf = (result, view = run.battle) => ({ item, question: run.battle.question, chosen: 1, correct: false, result, view, wasWrongNote: false, maxHpBefore: 50 });
  const base = { correct: false, damageDealt: 0, damageTaken: 0, reflected: 0, burn: 0 };
  let root = h('div');
  battle.render(root, bState(run, { phase: 'feedback', feedback: fbOf({ ...base, aegis: true, burn: 4, damageDealt: 4 }) }), bActions());
  const t = root.querySelector('.fb-dmg').textContent;
  assert(t.includes('아테나의 방패') && t.includes('화상으로 4 피해') && !t.includes('반격'), t);
  root = h('div');
  battle.render(root, bState(run, { phase: 'feedback', feedback: fbOf({ ...base, petrified: true }) }), bActions());
  assert(root.querySelector('.fb-dmg').textContent.includes('공격하지 못했다'));
  root = h('div');
  const view = { ...run.battle, player: { ...run.battle.player, maxHp: 40 } };
  battle.render(root, bState(run, { phase: 'feedback', feedback: fbOf({ ...base, hades: true, damageTaken: 9 }, view) }), bActions());
  assert(root.querySelector('.fb-dmg').textContent.includes('최대 체력 50 → 40'));
  root = h('div');
  battle.render(root, bState(run, { phase: 'powerkill', killBy: 'poseidon_wave' }), bActions());
  assert(root.querySelector('.power-line').textContent.includes('해일'));
});

// ---- fx ----
test('fx: Greek answer extras (aegis, hades, petrify, hermes, bolt, burn) within 820 ms and cleaned up', () => {
  const ex = fx.answerExtras({ correct: true, bolt: 4, burn: 6 }, { fast: true });
  assertEq(ex.map(x => x[1]), ['질풍!', '⚡ -4', '🔥 -6']);
  assertEq(fx.answerExtras({ correct: true, hits: [5] }, { fast: false }), [], 'no hermes label when slow');
  assertEq(fx.answerExtras({ correct: false, aegis: true }).map(x => x[1]), ['방패!']);
  assertEq(fx.answerExtras({ correct: false, hades: true }, { maxHpBefore: 50, maxHpAfter: 40 }).map(x => x[1]), ['하데스의 계약!', '최대 체력 50→40']);
  assertEq(fx.answerExtras({ correct: false, petrified: true }).map(x => x[1]), ['석화 — 공격 불가']);
  for (const reduced of [false, true]) {
    withStage(reduced, (stage, clock) => {
      const res = { correct: true, bolt: 4, burn: 6, hits: [10] };
      const dur = fx.playAnswerExtras(stage, res, { powers: ['zeus_bolt'], fast: true });
      assert(dur > 0 && dur <= 820, `dur ${dur}`);
      clock.advance(320);
      const t = stage.querySelector('[data-fx=enemy]').textContent;
      assert(t.includes('⚡ -4') && t.includes('🔥 -6') && t.includes('질풍!'), t);
      if (!reduced) assert(stage.querySelector('.fx-bolt'), 'bolt strike');
      clock.advance(dur);
      assertEq(transient(stage), 0); assertEq(clock.pending, 0);
    });
  }
});

test('fx: pandora shows a Korean banner per outcome; poseidon wave and medusa gaze fit the kill window', () => {
  assert(fx.pandoraText({ outcome: 'heal', amount: 12 }).includes('회복'));
  assert(fx.pandoraText({ outcome: 'gold', amount: 30 }).includes('+30'));
  assert(fx.pandoraText({ outcome: 'curse', amount: 8 }).includes('꽝'));
  assert(fx.pandoraText({ outcome: 'kill', killed: true }).includes('적'));
  assert(fx.pandoraText({ outcome: 'kill', killed: false, damage: 99 }).includes('−99'));
  for (const reduced of [false, true]) {
    for (const outcome of ['kill', 'heal', 'gold', 'curse']) {
      withStage(reduced, (stage, clock) => {
        const dur = fx.playPower(stage, 'pandora_box', { name: '판도라의 상자', outcome, amount: 10, damage: 20, killed: outcome === 'kill' });
        assert(dur <= 1100);
        assert(stage.querySelector(`.fx-pandora.is-${outcome}`), `${outcome} banner`);
        clock.advance(dur);
        assertEq(transient(stage), 0); assertEq(clock.pending, 0);
      });
    }
    withStage(reduced, (stage, clock) => {
      fx.playPower(stage, 'poseidon_wave', { name: '포세이돈의 해일', damage: 40 });
      clock.advance(250);
      assert(stage.querySelector('.fx-dmg.is-wave').textContent.includes('-40'));
      if (!reduced) assert(stage.querySelector('.fx-wave'), 'wave sweep');
      clock.advance(1100); assertEq(transient(stage), 0);
    });
  }
});

// ---- reward ----
function rewardRun(curPot, offerPot) {
  let r = startFloor(newRun('adventurer', 0, defaultMeta(), 9));
  r = addItem(r, 'iron_sword', curPot);
  r = afterBattle(r, true);
  return { ...r, pendingRewards: ['reading_blade', 'potion', 'leather_armor'], pendingPotentials: offerPot ? { reading_blade: offerPot } : {} };
}
test('reward: a weapon card shows its potential; the replace confirm says which potential is lost', () => {
  const offer = pot('epic', 6);
  let root = h('div');
  reward.render(root, { run: rewardRun(pot('unique', 2), offer), confirmPick: null }, { setKeys: noop, chooseReward: noop, cancelPick: noop });
  const card = root.querySelector('.reward-card.has-pot');
  assert(card && card.classList.contains('g-epic') && card.querySelectorAll('.pot-line').length === 3, 'potential on the card');
  assert(root.querySelector('.passive.pot-chip.g-unique'), 'owned weapon chip shows its grade');
  root = h('div');
  reward.render(root, { run: rewardRun(pot('unique', 2), offer), confirmPick: { screen: 'reward', id: 'reading_blade' } }, { setKeys: noop, chooseReward: noop, cancelPick: noop });
  assert(root.querySelector('.rc-confirm').textContent.includes('현재 무기의 유니크 잠재가 사라집니다'));
  root = h('div');
  reward.render(root, { run: rewardRun(null, null), confirmPick: { screen: 'reward', id: 'reading_blade' } }, { setKeys: noop, chooseReward: noop, cancelPick: noop });
  assert(!root.querySelector('.reward-card.has-pot'));
  assert(!root.querySelector('.rc-confirm').textContent.includes('잠재'), 'nothing to lose: no warning');
});

// ---- merchant ----
function merchantRun(curPot = null, gold = 500) {
  let r = startFloor({ ...newRun('adventurer', 1, defaultMeta(), 11), floor: B.merchantFloor });
  r = addItem(r, 'iron_sword', curPot);
  r = chooseReward({ ...afterBattle(r, true), gold }, null);
  return { ...r, merchant: { ...r.merchant, stock: ['reading_blade', ...r.merchant.stock.slice(1)], stockPotentials: { reading_blade: pot('rare', 8) } } };
}
const mActions = (o = {}) => ({ setKeys: noop, shopBuy: noop, openSlots: noop, leaveShop: noop, cancelPick: noop, openAwaken: noop, leaveToTitle: noop, ...o });

test('merchant: weapon stock potential, current-weapon potential summary, 각성석 button with price / reason', () => {
  const cur = pot('epic', 2);
  const run = merchantRun(cur);
  let opened = 0;
  let root = h('div');
  merchant.render(root, { run }, mActions({ openAwaken: () => { opened += 1; } }));
  assert(root.querySelector('.shop-card.has-pot .pot-line'), 'stock weapon potential');
  assert(root.querySelector('.merchant-equip .pot.g-epic'), 'current weapon potential');
  const b = root.querySelector('.btn-awaken-open');
  assert(b && !b.disabled && b.textContent.includes(String(awakenCost(run))), 'stone price');
  b.click();
  assertEq(opened, 1);
  root = h('div');
  merchant.render(root, { run: { ...run, gold: 0 } }, mActions());
  assert(root.querySelector('.btn-awaken-open').disabled, 'no gold: disabled');
  assert(root.querySelector('.awaken-offer').textContent.includes('골드가 모자라요'), 'reason shown');
  root = h('div');
  merchant.render(root, { run, confirmPick: { screen: 'merchant', id: 'reading_blade' } }, mActions());
  assert(root.querySelector('.rc-confirm').textContent.includes('현재 무기의 에픽 잠재가 사라집니다'));
});

// ---- awaken screen ----
const aActions = (o = {}) => ({ setKeys: noop, awaken: noop, awakenDone: noop, closeAwaken: noop, leaveToTitle: noop, cancelPick: noop, ...o });
test('awaken: entering shows the stored result statically and never awakens by itself', () => {
  const run = awaken(merchantRun(pot('epic', 2)));
  const snap = JSON.stringify(run);
  let calls = 0, keys = null;
  const root = h('div');
  awakenUi.render(root, { run, awk: null }, aActions({ awaken: () => { calls += 1; }, setKeys: (f) => { keys = f; } }));
  assertEq(calls, 0, 'no auto awaken');
  assertEq(JSON.stringify(run), snap, 'run untouched');
  assert(root.querySelector('.awk-compare.is-static'), 'static');
  assert(root.querySelector('.awk-after').querySelectorAll('.pot-line').length === 3);
  assert(root.querySelector('.awk-before'), 'before shown');
  const btn = root.querySelector('.btn-awaken');
  assert(btn.textContent.includes('다시 각성') && btn.textContent.includes(String(awakenCost(run))), btn.textContent);
  btn.click();
  assertEq(calls, 1);
  assert(keys({ code: 'KeyA', key: 'a' }) === true);
  assertEq(calls, 2);
});

test('awaken: grade-up and triple-resonance results; locked while animating or within 400 ms', () => {
  const base = merchantRun(pot('epic', 2));
  const up = { before: pot('epic', 2), after: pot('unique', 4), gradeUp: true, resonance: false };
  let run = { ...addItem(base, 'iron_sword', up.after), merchant: { ...base.merchant, lastAwaken: up } };
  let root = h('div');
  awakenUi.render(root, { run, awk: null }, aActions());
  assert(root.querySelector('.awk-result.is-gradeup').textContent.includes('에픽 → 유니크'));
  const resA = { before: pot('unique', 4), after: RES, gradeUp: true, resonance: true };
  run = { ...addItem(base, 'iron_sword', RES), merchant: { ...base.merchant, lastAwaken: resA } };
  root = h('div');
  awakenUi.render(root, { run, awk: { animating: true, id: 1, lockUntil: Date.now() + 400 } }, aActions());
  assert(root.querySelector('.awk-result.is-resonance').textContent.includes('삼중 공명'));
  assert(root.querySelector('.awk-compare.is-rolling.fx-resonance'), 'animating with the burst');
  assert(root.querySelector('.btn-awaken').disabled, 'locked while animating');
  // reduced motion: no animation, still locked for AWAKEN_LOCK_MS
  root = h('div');
  awakenUi.render(root, { run, awk: { animating: false, id: 2, lockUntil: Date.now() + 400 } }, aActions());
  assert(root.querySelector('.btn-awaken').disabled, 'locked under reduced motion');
  assert(awakenUi.AWAKEN_LOCK_MS >= 400);
  assert(awakenUi.awakenLocked({ animating: false, lockUntil: 1000 }, 999));
  assert(!awakenUi.awakenLocked({ animating: false, lockUntil: 1000 }, 1000));
  assert(!awakenUi.awakenLocked(null, 0));
  // a stale lastAwaken (the weapon changed since) is not shown as this weapon's result
  run = { ...addItem(base, 'iron_sword', pot('rare', 1)), merchant: { ...base.merchant, lastAwaken: up } };
  root = h('div');
  awakenUi.render(root, { run, awk: null }, aActions());
  assert(!root.querySelector('.awk-result') && root.querySelector('.btn-awaken').textContent.includes('각성!'));
  // cannot afford: disabled with the reason
  root = h('div');
  awakenUi.render(root, { run: { ...run, gold: 0 }, awk: null }, aActions());
  assert(root.querySelector('.btn-awaken').disabled && root.querySelector('.awk-why').textContent.includes('골드'));
  assert(GRADES.includes(weaponOf(run).potential.grade));
});

test('awaken: rerolling a triple resonance / legendary potential asks for a second tap naming the loss', () => {
  assertEq(awakenUi.awakenLossText(RES), '삼중 공명이 사라집니다');
  const leg = sanitizePotential({ grade: 'legendary', lines: [{ type: 'atk_pct', grade: 'legendary' }, { type: 'gold_pct', grade: 'unique' }, { type: 'atk_pct', grade: 'legendary' }] });
  assertEq(awakenUi.awakenLossText(leg), '레전드리 잠재 3줄이 다시 뽑힙니다');
  assertEq(awakenUi.awakenLossText(pot('unique', 3)), null);
  assertEq(awakenUi.awakenLossText(null), null);
  const base = merchantRun(pot('epic', 2));
  const run = { ...addItem(base, 'iron_sword', RES), merchant: { ...base.merchant, lastAwaken: { before: pot('unique', 4), after: RES, gradeUp: true, resonance: true } } };
  let cancels = 0;
  let root = h('div');
  awakenUi.render(root, { run, awk: null, confirmPick: null }, aActions());
  assert(!root.querySelector('.awk-confirm'), 'no confirm before the first tap');
  root = h('div');
  awakenUi.render(root, { run, awk: null, confirmPick: { screen: 'awaken', id: 'stone', at: 0 } }, aActions({ cancelPick: () => { cancels += 1; } }));
  const c = root.querySelector('.awk-confirm');
  assert(c && c.textContent.includes('삼중 공명이 사라집니다'), 'confirm names the loss');
  assert(root.querySelector('.btn-awaken.is-confirm').textContent.includes('그래도 각성'));
  c.querySelector('button').click();
  assertEq(cancels, 1);
  // an epic potential needs no confirm even with a stale confirmPick
  root = h('div');
  awakenUi.render(root, { run: base, awk: null, confirmPick: { screen: 'awaken', id: 'stone', at: 0 } }, aActions());
  assert(!root.querySelector('.awk-confirm'));
});

test('fx: a pandora curse that deals 0 damage reads as a lucky escape', () => {
  assert(fx.pandoraText({ outcome: 'curse', amount: 0 }).includes('운 좋게 무사했다'));
  assert(!fx.pandoraText({ outcome: 'curse', amount: 0 }).includes('−0'));
});
