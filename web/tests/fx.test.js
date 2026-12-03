import { test, assert, assertEq } from './harness.js';
import { h } from '../js/uikit.js';
import { spriteEl } from '../js/sprites/index.js';
import * as fx from '../js/fx.js';
import * as battle from '../js/ui/battle.js';

// Deterministic clock: fx schedules through it, tests advance it.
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
        const v = q.get(best);
        q.delete(best);
        now = v.t;
        v.fn();
      }
      now = end;
    },
    get pending() { return q.size; },
  };
}

function makeStage() {
  const stage = h('section', { class: 'arena' },
    h('div', { class: 'fighter player' }, h('div', { class: 'fx-body', 'data-fx': 'player' }, spriteEl('skeleton', { scale: 2 }))),
    h('div', { class: 'combo' }, h('span', { class: 'combo-n' }, '3')),
    h('div', { class: 'fighter enemy' }, h('div', { class: 'fx-body', 'data-fx': 'enemy' }, spriteEl('slime', { scale: 2 }))));
  document.body.append(stage);
  return stage;
}

// Run fn with a fake clock and a forced motion preference, restoring globals afterwards.
function withFx(reduced, fn) {
  const clock = fakeClock();
  fx.setScheduler(clock);
  fx.setReducedMotion(reduced);
  const stage = makeStage();
  try { fn(stage, clock); } finally {
    fx.cancelAll(stage);
    stage.remove();
    fx.setScheduler(null);
    fx.setReducedMotion(null);
  }
}

const transient = (stage) => stage.querySelectorAll('.fx-node').length;
const fxClasses = (stage) => [stage, ...stage.querySelectorAll('*')]
  .flatMap(el => [...el.classList].filter(c => c.startsWith('fx-') && c !== 'fx-body' || c === 'shake' || c === 'is-attack'));

const PLAYS = [
  ['playCorrect', (s) => fx.playCorrect(s, { damage: 12, combo: 3, killed: false }), 750],
  ['playCorrect killed', (s) => fx.playCorrect(s, { damage: 40, combo: 5, killed: true }), 1000],
  ['playWrong', (s) => fx.playWrong(s, { damage: 7 }), 750],
  ['playBossIntro', (s) => fx.playBossIntro(s, '용'), 2000],
  ['playLevelUp', (s) => fx.playLevelUp(s), 750],
  ['playRevive', (s) => fx.playRevive(s), 1000],
];

for (const [name, play, cap] of PLAYS) {
  test(`fx: ${name} adds transient nodes and clears them within ${cap} ms`, () => {
    withFx(false, (stage, clock) => {
      const dur = play(stage);
      assert(typeof dur === 'number' && dur > 0 && dur <= cap, `${name} duration ${dur} > ${cap}`);
      assert(transient(stage) > 0, `${name} created no transient nodes`);
      clock.advance(dur);
      assertEq(transient(stage), 0, `${name} nodes left after ${dur} ms`);
      assertEq(fxClasses(stage), [], `${name} classes left`);
      assertEq(clock.pending, 0, `${name} timers left`);
    });
  });
}

test('fx: correct shows the attack frame, a slash, a damage number and a white flash', () => {
  withFx(false, (stage, clock) => {
    fx.playCorrect(stage, { damage: 12, combo: 1, killed: false });
    clock.advance(100);
    assert(stage.querySelector('[data-fx=player] .sprite.is-attack'), 'attack frame');
    assert(stage.querySelector('[data-fx=enemy] .fx-slash'), 'slash');
    const dmg = stage.querySelector('.fx-dmg');
    assert(dmg && dmg.textContent === '-12', 'damage number');
    assert(stage.querySelector('[data-fx=enemy].fx-flash'), 'white flash');
  });
});

test('fx: kill scatters pixel particles; wrong shakes the arena', () => {
  withFx(false, (stage, clock) => {
    fx.playCorrect(stage, { damage: 40, combo: 0, killed: true });
    clock.advance(300);
    assert(stage.querySelectorAll('.fx-px').length >= 8, 'particles');
  });
  withFx(false, (stage, clock) => {
    fx.playWrong(stage, { damage: 5 });
    clock.advance(150);
    assert(stage.classList.contains('shake'), 'shake');
    assert(stage.querySelector('[data-fx=enemy].fx-lunge'), 'enemy lunge');
    assert(stage.querySelector('[data-fx=player].fx-hurt'), 'red flash');
  });
});

test('fx: level-up text shows the new level', () => {
  withFx(false, (stage) => {
    fx.playLevelUp(stage, 7);
    const t = stage.querySelector('.fx-lvl');
    assert(t && t.textContent.includes('Lv 7'), 'Lv 7 shown');
  });
});

test('fx: cancelAll removes nodes, classes and timers immediately', () => {
  withFx(false, (stage, clock) => {
    fx.playCorrect(stage, { damage: 40, combo: 10, killed: true });
    fx.playWrong(stage, { damage: 3 });
    fx.playLevelUp(stage);
    fx.playRevive(stage);
    fx.playBossIntro(stage, '마왕');
    clock.advance(250);
    assert(transient(stage) > 0, 'something playing');
    fx.cancelAll(stage);
    assertEq(transient(stage), 0, 'nodes');
    assertEq(fxClasses(stage), [], 'classes');
    assertEq(clock.pending, 0, 'timers');
    assert(stage.querySelector('[data-fx=player] .sprite.is-idle'), 'idle frame restored');
  });
});

test('fx: cancelAll() with no stage cancels every stage', () => {
  withFx(false, (stage, clock) => {
    fx.playWrong(stage, { damage: 3 });
    fx.cancelAll();
    assertEq(transient(stage), 0);
    assertEq(clock.pending, 0);
  });
});

test('fx: reduced motion creates no shake and no particles, only a short flash', () => {
  withFx(true, (stage, clock) => {
    assertEq(fx.prefersReducedMotion(), true);
    fx.playWrong(stage, { damage: 5 });
    fx.playCorrect(stage, { damage: 40, combo: 10, killed: true });
    fx.playRevive(stage);
    fx.playLevelUp(stage);
    for (let t = 0; t < 1000; t += 25) {
      assert(!stage.classList.contains('shake'), `shake at ${t}`);
      assertEq(stage.querySelectorAll('.fx-px, .fx-slash, .fx-bone, .fx-pillar').length, 0, `motion nodes at ${t}`);
      assert(!stage.querySelector('.fx-lunge'), `lunge at ${t}`);
      clock.advance(25);
    }
    assertEq(transient(stage), 0, 'cleared');
  });
});

test('fx: a second play restarts cleanly (no stacked flashes)', () => {
  withFx(false, (stage, clock) => {
    fx.playCorrect(stage, { damage: 1, combo: 0, killed: false });
    clock.advance(50);
    fx.playCorrect(stage, { damage: 2, combo: 0, killed: false });
    clock.advance(750);
    assertEq(transient(stage), 0);
    assertEq(fxClasses(stage), []);
  });
});

// ---- battle render: sprite for known enemies, emoji for unknown (old saves) ----
function battleState(enemyName, emoji) {
  const item = { id: 't:1', type: 'reading', prompt: '水', answer: 'みず', gloss: 'water' };
  const player = { hp: 30, maxHp: 30, atk: 5, revivesLeft: 0, hintsLeft: 0 };
  const enemy = { name: enemyName, emoji, hp: 10, maxHp: 10, atk: 3, boss: false };
  const run = {
    character: 'adventurer', zone: 0, floor: 2, level: 1, exp: 0, items: [], player,
    battle: { player, enemy, combo: 0, question: { itemId: item.id, choices: ['みず', 'ひ', 'き', 'つち'], answerIndex: 0 } },
  };
  return {
    debug: true, run, zones: { 0: { items: [item] } }, meta: { wrongNotes: {} },
    ui: { phase: 'ask', deadline: Date.now() + 10000, limitMs: 10000, feedback: null, toast: null },
  };
}
const noop = () => {};
const actions = { setKeys: noop, answer: noop, advance: noop, useHint: noop, useTool: noop, leaveBattle: noop };

test('battle: known enemy and the hero render as pixel sprites', () => {
  const root = h('div');
  battle.render(root, battleState('슬라임', '🟢'), actions);
  const enemy = root.querySelector('[data-fx=enemy]');
  assert(enemy && enemy.querySelector('.sprite[data-sprite=slime]'), 'enemy sprite');
  assert(root.querySelector('[data-fx=player] .sprite[data-sprite=adventurer]'), 'hero sprite');
  assert(!enemy.textContent.includes('🟢'), 'no emoji when a sprite exists');
});

test('battle: unknown enemy name falls back to its emoji', () => {
  const root = h('div');
  battle.render(root, battleState('수수께끼 괴물', '👾'), actions);
  const enemy = root.querySelector('[data-fx=enemy]');
  assert(enemy && !enemy.querySelector('.sprite'), 'no sprite');
  assert(enemy.textContent.includes('👾'), 'emoji fallback');
});

// ---- boss banner survives a re-render ----
test('fx: resumeBossIntro re-attaches the banner for the remaining time only, without the enemy scale-in', () => {
  withFx(false, (stage, clock) => {
    const dur = fx.playBossIntro(stage, '용');
    clock.advance(1000);
    fx.cancelAll(stage); // what render() does
    assertEq(stage.querySelectorAll('.fx-banner').length, 0, 'cut by cancelAll');
    const left = fx.resumeBossIntro(stage, '용', dur - 1000);
    assertEq(left, dur - 1000);
    const b = stage.querySelector('.fx-banner');
    assert(b && b.textContent.includes('용'), 'banner back');
    assert(b.style.animationDelay === `-${1000}ms`, 'animation seeked to where it was');
    assert(!stage.querySelector('.fx-enter'), 'no enemy scale-in replay');
    clock.advance(left - 1);
    assertEq(stage.querySelectorAll('.fx-banner').length, 1, 'still there just before the end');
    clock.advance(1);
    assertEq(stage.querySelectorAll('.fx-banner').length, 0, 'gone at the end');
    assertEq(clock.pending, 0, 'timers left');
  });
  withFx(false, (stage) => {
    assertEq(fx.resumeBossIntro(stage, '용', 0), 0);
    assertEq(stage.querySelectorAll('.fx-banner').length, 0, 'nothing when expired');
  });
});

// ---- other screens carry sprites ----
import * as selectScreen from '../js/ui/select.js';
import * as resultScreen from '../js/ui/result.js';
import * as titleScreen from '../js/ui/title.js';
import { defaultMeta } from '../js/meta.js';
test('screens: title shows the five heroines, select one per card (8 characters), result the hero (down vs win)', () => {
  const meta = { ...defaultMeta(), placementDone: true };
  const a = { setKeys: noop };
  let root = h('div');
  titleScreen.render(root, { meta, run: null }, a);
  assertEq([...root.querySelectorAll('.title-party .sprite')].map(e => e.dataset.sprite), ['archer', 'mage', 'adventurer', 'rogue', 'pirate']);
  root = h('div');
  selectScreen.render(root, { meta, sel: { character: 'robot', zone: 0 } }, a);
  assertEq(root.querySelectorAll('.char-card').length, 8);
  for (const c of root.querySelectorAll('.char-card')) assert(c.querySelector('.sprite'), 'sprite on every card');
  assertEq(root.querySelectorAll('.char-card .sprite.is-attack').length, 1, 'only the selected card attacks');
  for (const [status, cls] of [['dead', 'is-down'], ['cleared', 'is-win']]) {
    root = h('div');
    resultScreen.render(root, { meta, res: { run: { status, character: 'skeleton', startZone: 0, zone: 0, floor: 2, level: 3, expGained: 5, wrongThisRun: [] }, wrong: [], newZones: [] } }, a);
    assert(root.querySelector(`.result-hero .sprite[data-sprite=skeleton].${cls}`), `result ${status}`);
  }
});
