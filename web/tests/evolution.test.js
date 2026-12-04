// Evolution of the non-human characters (skeleton / slime_hero / robot): stage from run.level, per-stage abilities,
// sprite key with fallback, the evolution moment (fx + toast) and save compatibility.
import { test, assert, assertEq } from './harness.js';
import { B } from '../js/balance.js';
import { CHARACTERS, CHARACTER_ORDER } from '../js/characters.js';
import { EVOLVING, EVOLVE_LEVELS, evolutionStage, formName, characterAt, evolvedAcross, bonusRevives } from '../js/evolution.js';
import { startBattle, setQuestion, answer } from '../js/combat.js';
import { newRun, startFloor, gainExp, onAnswered } from '../js/run.js';
import { defaultMeta } from '../js/meta.js';
import { saveRun, loadRun } from '../js/save.js';
import { SPRITES } from '../js/sprites/index.js';
import { heroSpriteKey, heroEl } from '../js/ui/hero.js';
import { h } from '../js/uikit.js';
import * as fx from '../js/fx.js';
import * as battle from '../js/ui/battle.js';
import * as selectScreen from '../js/ui/select.js';
import * as resultScreen from '../js/ui/result.js';

const EVO = ['skeleton', 'slime_hero', 'robot'];
const HUMANS = ['adventurer', 'archer', 'mage', 'rogue', 'pirate'];
// Exp that takes a run from (level, exp 0) to exactly `to`.
const expTo = (from, to) => { let n = 0; for (let l = from; l < to; l++) n += B.expToNext(l); return n; };

// ---------- stage ----------
test('evolution: stage thresholds Lv1–5 / 6–11 / 12+, only for the three non-humans', () => {
  assertEq(EVOLVE_LEVELS, [6, 12]);
  assertEq(EVOLVING, EVO);
  for (const id of EVO) {
    assertEq([1, 5, 6, 11, 12, 40].map(l => evolutionStage(id, l)), [1, 1, 2, 2, 3, 3], id);
  }
  for (const id of HUMANS) assertEq([1, 6, 12, 30].map(l => evolutionStage(id, l)), [1, 1, 1, 1], id);
  assertEq(evolutionStage('nobody', 20), 1, 'unknown id');
  assertEq(evolutionStage('skeleton', undefined), 1, 'missing level');
  assertEq(evolutionStage('skeleton', NaN), 1, 'bad level');
});
test('evolution: form names per stage; humans keep their class name', () => {
  assertEq([1, 2, 3].map(s => formName('skeleton', s)), ['해골 전사', '해골 기사', '해골 왕']);
  assertEq([1, 2, 3].map(s => formName('slime_hero', s)), ['슬라임 기사', '큰 슬라임 기사', '왕관 슬라임']);
  assertEq([1, 2, 3].map(s => formName('robot', s)), ['안드로이드', '강화 안드로이드', '메카']);
  assertEq(formName('mage', 3), '마법사');
});
test('evolution: evolvedAcross is the new stage only when a level change crosses 6 or 12', () => {
  for (const id of EVO) {
    assertEq(evolvedAcross(id, 5, 6), 2, `${id} 5→6`);
    assertEq(evolvedAcross(id, 4, 7), 2, `${id} 4→7`);
    assertEq(evolvedAcross(id, 11, 12), 3, `${id} 11→12`);
    assertEq(evolvedAcross(id, 5, 12), 3, `${id} 5→12 (double jump: final stage)`);
    for (const [a, b] of [[5, 5], [1, 5], [6, 7], [6, 11], [12, 13], [13, 20], [7, 6]]) assertEq(evolvedAcross(id, a, b), 0, `${id} ${a}→${b}`);
  }
  for (const id of HUMANS) assertEq(evolvedAcross(id, 5, 12), 0, id);
});

// ---------- abilities ----------
test('evolution: characterAt is the base character at stage 1 and for humans (same object values)', () => {
  for (const id of CHARACTER_ORDER) assertEq(characterAt(id, 1), CHARACTERS[id], id);
  for (const id of HUMANS) assertEq(characterAt(id, 20), CHARACTERS[id], id);
  assertEq(CHARACTERS.slime_hero.absorbMax, 3, 'select shows stage-1 values');
});
test('evolution: slime absorbMax 3 / 4 / 5 by stage, and combat caps stacks by the stage value', () => {
  assertEq([1, 6, 12].map(l => characterAt('slime_hero', l).absorbMax), [3, 4, 5]);
  const p = { hp: 1000, maxHp: 1000, atk: 10, revivesLeft: 0, hintsLeft: 0 };
  const e = { name: '슬라임', emoji: '🟢', hp: 1000, maxHp: 1000, atk: 5, boss: false };
  const wrongN = (lvl, n) => {
    let b = startBattle(p, e);
    for (let i = 0; i < n; i++) b = answer(setQuestion(b, 'q', { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 }), 1, { item: { id: 'q', type: 'reading' }, character: characterAt('slime_hero', lvl) }).battle;
    return b.absorbStacks;
  };
  assertEq([wrongN(1, 7), wrongN(6, 7), wrongN(12, 7)], [3, 4, 5]);
});
test('evolution: robot wrong-note bonus and time multiplier rise each stage', () => {
  const s = [1, 6, 12].map(l => characterAt('robot', l));
  assertEq(s[0].wrongNoteBonus, CHARACTERS.robot.wrongNoteBonus);
  assertEq(s[0].timeMul, CHARACTERS.robot.timeMul);
  assert(s[1].wrongNoteBonus > s[0].wrongNoteBonus && s[2].wrongNoteBonus > s[1].wrongNoteBonus, 'wrongNoteBonus up');
  assert(s[1].timeMul > s[0].timeMul && s[2].timeMul > s[1].timeMul, 'timeMul up');
  assert(s[2].wrongNoteBonus <= 3 && s[2].timeMul <= 2, 'small increases');
  // combat uses the passed character: wrong-note hit and expMul scale with the stage
  const b = setQuestion(startBattle({ hp: 50, maxHp: 50, atk: 10, revivesLeft: 0, hintsLeft: 0 }, { name: 'x', hp: 999, maxHp: 999, atk: 1 }), 'q', { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 });
  const hit = (c) => answer(b, 0, { item: { id: 'q', type: 'reading' }, isWrongNote: true, character: c }).result;
  assertEq(hit(s[2]).damageDealt, Math.round(10 * s[2].wrongNoteBonus));
  assertEq(hit(s[2]).expMul, s[2].wrongNoteBonus);
});

// ---------- skeleton revive ----------
test('evolution: skeleton gets +1 revive at stage 3 — once, whether reached mid-run or at the start', () => {
  assertEq([1, 2, 3].map(s => bonusRevives('skeleton', s)), [0, 0, 1]);
  assertEq(bonusRevives('robot', 3) + bonusRevives('adventurer', 3), 0);
  const base = CHARACTERS.skeleton.revives;
  assertEq(newRun('skeleton', 0, defaultMeta(), 1).player.revivesLeft, base, 'zone 0: Lv1');
  assertEq(newRun('skeleton', 3, defaultMeta(), 1).player.revivesLeft, base, 'zone 3: Lv10 (stage 2)');
  const deep = newRun('skeleton', 4, defaultMeta(), 1);
  assertEq(deep.level, 13);
  assertEq(deep.player.revivesLeft, base + 1, 'zone 4 starts at stage 3 with the bonus');
  assertEq(gainExp(startFloor(deep), 500).player.revivesLeft, base + 1, 'no second bonus later');
  // mid-run: Lv10 → 12 inside a battle (battle.player is authoritative)
  let r = startFloor(newRun('skeleton', 3, defaultMeta(), 1));
  r = gainExp(r, expTo(10, 11));
  assertEq([r.level, r.battle.player.revivesLeft], [11, base], 'Lv11: none yet');
  r = gainExp(r, expTo(11, 12));
  assertEq([r.level, r.battle.player.revivesLeft, r.player.revivesLeft], [12, base + 1, base + 1], 'Lv12: +1');
  r = gainExp(r, expTo(12, 15));
  assertEq(r.battle.player.revivesLeft, base + 1, 'further levels add nothing');
  // a used revive is not refunded by later levels; a jump straight over 12 adds exactly one
  const spent = { ...r, battle: { ...r.battle, player: { ...r.battle.player, revivesLeft: 0 } } };
  assertEq(gainExp(spent, 1000).battle.player.revivesLeft, 0);
  const jump = gainExp(startFloor(newRun('skeleton', 1, defaultMeta(), 1)), expTo(4, 14));
  assertEq([jump.level, jump.player.revivesLeft], [14, base + 1]);
  // outside a battle (run.player) too
  const out = gainExp({ ...newRun('skeleton', 3, defaultMeta(), 1), battle: null }, expTo(10, 12));
  assertEq(out.player.revivesLeft, base + 1);
  // other characters never get it
  assertEq(gainExp(startFloor(newRun('robot', 3, defaultMeta(), 1)), expTo(10, 13)).player.revivesLeft, 0);
});
test('evolution: onAnswered levels through 12 → the extra revive is usable in the same battle', () => {
  let r = startFloor(newRun('skeleton', 3, defaultMeta(), 2));
  r = { ...r, exp: B.expToNext(10) - 1, level: 10 };
  r = gainExp(r, 1); // Lv11
  r = { ...r, exp: B.expToNext(11) - 1 };
  const b = setQuestion(r.battle, 'q', { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 });
  const res = answer(b, 0, { item: { id: 'q', type: 'reading' }, character: characterAt('skeleton', r.level) });
  const after = onAnswered({ ...r, battle: b }, res, { id: 'q' });
  assertEq(after.level, 12);
  assertEq(after.battle.player.revivesLeft, CHARACTERS.skeleton.revives + 1);
});

// ---------- sprites ----------
test('evolution: hero sprite key is `${id}_${stage}` when that sprite exists, else the base key', () => {
  const saved = {};
  for (const id of EVO) for (const s of [2, 3]) saved[`${id}_${s}`] = SPRITES[`${id}_${s}`];
  try {
    for (const k of Object.keys(saved)) delete SPRITES[k];
    for (const id of EVO) assertEq([1, 2, 3].map(s => heroSpriteKey(id, 'f', s)), [id, id, id], `${id} no sprites → base`);
    SPRITES.skeleton_2 = SPRITES.skeleton;
    assertEq([1, 2, 3].map(s => heroSpriteKey('skeleton', 'f', s)), ['skeleton', 'skeleton_2', 'skeleton'], 'stage 3 missing → base');
    assertEq(heroEl('skeleton', { stage: 2, scale: 2 }).dataset.sprite, 'skeleton_2');
    SPRITES.mage_2 = SPRITES.mage;
    assertEq(heroSpriteKey('mage', 'f', 2), 'mage', 'humans never evolve');
    delete SPRITES.mage_2;
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v) SPRITES[k] = v; else delete SPRITES[k]; }
  }
  assertEq(heroSpriteKey('archer', 'm', 1), SPRITES.archer_m ? 'archer_m' : 'archer', 'gender path unchanged');
  assertEq(heroSpriteKey('nobody'), 'adventurer');
  for (const id of EVO) for (const s of [2, 3]) {
    const k = heroSpriteKey(id, 'f', s);
    assert(k === id || k === `${id}_${s}`, k);
  }
});

// ---------- evolution moment ----------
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
    h('div', { class: 'fighter player' }, h('div', { class: 'fx-body', 'data-fx': 'player' }, heroEl('skeleton', { scale: 2 }))),
    h('div', { class: 'fighter enemy' }, h('div', { class: 'fx-body', 'data-fx': 'enemy' }, h('div'))));
  document.body.append(stage);
  try { fn(stage, clock); } finally { fx.cancelAll(stage); stage.remove(); fx.setScheduler(null); fx.setReducedMotion(null); }
}
test('evolution fx: banner "<name> 진화! → <form>", light burst, glow; done within the 0.8 s correct window', () => {
  for (const reduced of [false, true]) {
    withStage(reduced, (stage, clock) => {
      const dur = fx.playEvolve(stage, { name: '스켈레톤', form: '해골 기사' });
      assert(dur > 0 && dur <= 800, `duration ${dur}`);
      const banner = stage.querySelector('.fx-evolve');
      assert(banner && banner.textContent === '스켈레톤 진화! → 해골 기사', banner && banner.textContent);
      assertEq(banner.getAttribute('aria-hidden'), 'true', 'visual only (the toast announces it)');
      if (!reduced) assert(stage.querySelector('.fx-evolve-burst'), 'light burst');
      else { assert(!stage.querySelector('.fx-evolve-burst'), 'no burst when reduced'); assert(banner.classList.contains('fx-still'), 'still banner'); }
      clock.advance(dur);
      assertEq(stage.querySelectorAll('.fx-node').length, 0, 'cleaned up');
      assertEq(clock.pending, 0, 'timers');
    });
  }
});

const qItem = { id: 't:1', type: 'reading', prompt: '水', answer: 'みず', gloss: 'water' };
function evoRun(char, level) {
  let r = newRun(char, 0, defaultMeta(), 7);
  r = startFloor({ ...r, level });
  return { ...r, battle: { ...r.battle, question: { itemId: qItem.id, choices: ['みず', 'ひ', 'き', 'つち'], answerIndex: 0 } } };
}
const noop = () => {};
const acts = { setKeys: noop, answer: noop, advance: noop, useHint: noop, useTool: noop, leaveBattle: noop, usePower: noop };
const bState = (run, ui = {}) => ({ debug: true, run, zones: { 0: { items: [qItem] } }, meta: { wrongNotes: {} },
  ui: { phase: 'ask', deadline: Date.now() + 10000, limitMs: 10000, feedback: null, toast: null, ...ui } });

test('evolution UI: battle shows the current form name and the stage sprite (fallback to base)', () => {
  for (const [lvl, form] of [[1, '해골 전사'], [6, '해골 기사'], [12, '해골 왕']]) {
    const root = h('div');
    battle.render(root, bState(evoRun('skeleton', lvl)), acts);
    assert(root.querySelector('.player .f-name').textContent.includes(form), `Lv${lvl} ${form}`);
    const key = root.querySelector('[data-fx=player] .sprite').dataset.sprite;
    assertEq(key, heroSpriteKey('skeleton', 'f', evolutionStage('skeleton', lvl)));
  }
  const root = h('div');
  battle.render(root, bState(evoRun('mage', 12)), acts);
  assert(root.querySelector('.player .f-name').textContent.includes('마법사'));
});
test('evolution UI: an evolving answer announces "진화" (sr-only toast); a plain level-up does not', () => {
  const run = evoRun('slime_hero', 6);
  const fb = (evolved) => ({ item: qItem, question: run.battle.question, chosen: 0, correct: true, result: { correct: true, hits: [3] }, view: run.battle, wasWrongNote: false, levelUp: true, evolved });
  let root = h('div');
  battle.render(root, bState(run, { phase: 'feedback', feedback: fb(2) }), acts);
  const toast = root.querySelector('.toast');
  assert(toast && toast.classList.contains('sr-only') && toast.textContent.includes('슬라임 진화! → 큰 슬라임 기사'), toast && toast.textContent);
  root = h('div');
  battle.render(root, bState(run, { phase: 'feedback', feedback: fb(0) }), acts);
  assert(!root.querySelector('.toast').textContent.includes('진화'), 'level-up only');
});
test('evolution UI: robot wrong-note chip shows the stage bonus', () => {
  const run = evoRun('robot', 12);
  const root = h('div');
  battle.render(root, { ...bState(run), meta: { wrongNotes: { [qItem.id]: 1 } } }, acts);
  assert(root.querySelector('.chip-note').textContent.includes(`×${characterAt('robot', 12).wrongNoteBonus}`));
});
test('evolution UI: select cards of evolving characters say "Lv 6·12에 진화"; result shows the final form', () => {
  const root = h('div');
  selectScreen.render(root, { meta: { ...defaultMeta(), unlockedZones: [0] }, sel: { character: 'skeleton', zone: 0 } }, { setKeys: noop, selChar: noop, selGender: noop, selZone: noop, startRun: noop, go: noop });
  for (const id of CHARACTER_ORDER) {
    const txt = root.querySelector(`[data-char=${id}]`).textContent;
    assertEq(txt.includes('Lv 6·12에 진화'), EVO.includes(id), id);
  }
  const res = h('div');
  const run = { ...newRun('robot', 4, defaultMeta(), 3), status: 'dead', battle: null };
  resultScreen.render(res, { res: { run, wrong: [] }, meta: defaultMeta() }, { setKeys: noop, playAgain: noop, toTitle: noop });
  assert(res.textContent.includes('메카'), 'form name on result');
  assertEq(res.querySelector('.result-hero .sprite').dataset.sprite, heroSpriteKey('robot', 'f', 3));
});

// ---------- saves ----------
test('evolution: no stored stage — runs stay plain JSON and old saves load with the stage from their level', () => {
  const r = gainExp(startFloor(newRun('skeleton', 3, defaultMeta(), 5)), expTo(10, 12));
  const json = JSON.parse(JSON.stringify(r));
  assertEq(json, r, 'JSON round-trip');
  assert(!('stage' in r) && !('evolution' in r), 'nothing new stored');
  saveRun(r);
  const back = loadRun();
  assertEq(evolutionStage(back.character, back.level), 3);
  assertEq(back.player.revivesLeft, r.player.revivesLeft);
  // an old save (pre-evolution) at Lv7: stage 2 from the level, nothing else needed
  const old = { ...newRun('slime_hero', 2, defaultMeta(), 5), level: 7 };
  saveRun(old);
  const o = loadRun();
  assertEq([evolutionStage(o.character, o.level), characterAt(o.character, o.level).absorbMax], [2, 4]);
});
