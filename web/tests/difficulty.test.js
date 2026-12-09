// Difficulty modes (보통 / 어려움 / 지옥): defaults, save migration, multipliers, best records, UI.
import { test, assert, assertEq } from './harness.js';
import { DIFFICULTIES, DIFFICULTY_ORDER, isDifficulty, difficultyOf, nextDifficulty } from '../js/difficulty.js';
import { B } from '../js/balance.js';
import { makeRng } from '../js/rng.js';
import { makeEnemy, startBattle, setQuestion, answer } from '../js/combat.js';
import { getPower } from '../js/powers.js';
import { CHARACTERS } from '../js/characters.js';
import { newRun, startFloor, afterBattle, chooseReward, migrateRun, questionTimeMs, floorHealPct, floorHealAmount, gainExp } from '../js/run.js';
import { defaultMeta, endRun, rememberDifficulty, runPoints, recordBest } from '../js/meta.js';
import { loadMeta, saveMeta, loadRun, saveRun } from '../js/save.js';
import { merchantPrice } from '../js/shop.js';
import { awakenCost } from '../js/potential.js';
import { priceOf, getItem } from '../js/items.js';
import { h } from '../js/uikit.js';
import * as select from '../js/ui/select.js';
import * as battle from '../js/ui/battle.js';
import * as result from '../js/ui/result.js';
import * as title from '../js/ui/title.js';

const KM = 'jrl.meta.v1', KR = 'jrl.run.v1';
function sandbox(fn) {
  const bm = localStorage.getItem(KM), br = localStorage.getItem(KR);
  try { return fn(); } finally {
    for (const [k, v] of [[KM, bm], [KR, br]]) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
  }
}
const noop = () => {};

test('difficulty: three modes in order, normal is all ×1, harder modes scale up and pay more points', () => {
  assertEq(DIFFICULTY_ORDER, ['normal', 'hard', 'hell']);
  assertEq(DIFFICULTY_ORDER.map(d => DIFFICULTIES[d].name), ['보통', '어려움', '지옥']);
  const n = DIFFICULTIES.normal;
  for (const k of ['enemyHpMul', 'enemyAtkMul', 'timeMul', 'priceMul', 'healMul', 'pointsMul']) assertEq(n[k], 1, k);
  const [, hd, hl] = DIFFICULTY_ORDER.map(d => DIFFICULTIES[d]);
  for (const k of ['enemyHpMul', 'enemyAtkMul', 'priceMul', 'pointsMul']) assert(n[k] <= hd[k] && hd[k] < hl[k], k);
  for (const k of ['timeMul', 'healMul']) assert(n[k] >= hd[k] && hd[k] >= hl[k] && hl[k] > 0, k);
  assertEq(hd.pointsMul, 1.5); assertEq(hl.pointsMul, 2.5);
  for (const d of DIFFICULTY_ORDER) assert(DIFFICULTIES[d].desc && !DIFFICULTIES[d].desc.includes('\n'), `${d} one-line desc`);
  assert(isDifficulty('hell') && !isDifficulty('x') && !isDifficulty(undefined) && !isDifficulty('toString'));
  assertEq(difficultyOf('zzz').id, 'normal');
  assertEq(['normal', 'hard', 'hell', 'bad'].map(nextDifficulty), ['hard', 'hell', 'normal', 'hard']);
});

test('difficulty defaults: newRun is normal unless given; meta remembers the last one', () => {
  assertEq(newRun('adventurer', 0, defaultMeta(), 1).difficulty, 'normal');
  assertEq(newRun('adventurer', 0, defaultMeta(), 1, 'f', 'hell').difficulty, 'hell');
  assertEq(newRun('adventurer', 0, defaultMeta(), 1, 'f', 'nope').difficulty, 'normal');
  assertEq(defaultMeta().lastDifficulty, 'normal');
  assertEq(defaultMeta().best, {});
  assertEq(rememberDifficulty(defaultMeta(), 'hard').lastDifficulty, 'hard');
  const m = defaultMeta();
  assertEq(rememberDifficulty(m, 'bogus'), m, 'invalid ignored');
});

test('difficulty save/migrate: old or invalid runs become normal; valid kept; meta sanitised', () => sandbox(() => {
  const r = newRun('mage', 0, defaultMeta(), 3);
  const old = { ...r }; delete old.difficulty;
  assertEq(migrateRun(old).difficulty, 'normal');
  assertEq(migrateRun({ ...r, difficulty: 7 }).difficulty, 'normal');
  assertEq(migrateRun({ ...r, difficulty: 'hard' }).difficulty, 'hard');
  saveRun(old); assertEq(loadRun().difficulty, 'normal');
  saveRun({ ...r, difficulty: 'hell' }); assertEq(loadRun().difficulty, 'hell');
  saveMeta({ ...defaultMeta(), lastDifficulty: 'hell', best: { hard: { zone: 2, floor: 3, cleared: false } } });
  assertEq(loadMeta().lastDifficulty, 'hell');
  assertEq(loadMeta().best, { hard: { zone: 2, floor: 3, cleared: false } });
  localStorage.setItem(KM, JSON.stringify({ ...defaultMeta(), lastDifficulty: 'insane',
    best: { normal: { zone: 9, floor: 1 }, hard: 'x', hell: { zone: 1, floor: 2, cleared: 1 }, weird: { zone: 1, floor: 1 } } }));
  const m = loadMeta();
  assertEq(m.lastDifficulty, 'normal');
  assertEq(m.best, { hell: { zone: 1, floor: 2, cleared: true } });
  const pre = defaultMeta(); delete pre.lastDifficulty; delete pre.best;
  localStorage.setItem(KM, JSON.stringify(pre));
  assertEq(loadMeta(), defaultMeta(), 'a pre-difficulty meta loads with the defaults');
}));

test('difficulty multipliers: enemy hp/atk (normal = exactly the base formula)', () => {
  for (const [z, f] of [[0, 1], [0, 5], [3, 2], [7, 5]]) {
    const n = makeEnemy(z, f, makeRng(5));
    assertEq(n.hp, B.enemyHp(z, f)); assertEq(n.atk, B.enemyAtk(z, f));
    assertEq(makeEnemy(z, f, makeRng(5), 'normal'), n);
    for (const d of ['hard', 'hell']) {
      const e = makeEnemy(z, f, makeRng(5), d);
      const D = DIFFICULTIES[d];
      assertEq(e.name, n.name, 'same enemy roll');
      assertEq(e.hp, Math.round(B.enemyHp(z, f) * D.enemyHpMul)); assertEq(e.maxHp, e.hp);
      assertEq(e.atk, Math.max(1, Math.round(B.enemyAtk(z, f) * D.enemyAtkMul)));
    }
  }
  const run = newRun('adventurer', 2, defaultMeta(), 9, 'f', 'hell');
  const b = startFloor(run).battle;
  assertEq(b.enemy.hp, Math.round(B.enemyHp(2, 1) * DIFFICULTIES.hell.enemyHpMul));
});

test('difficulty multipliers: question time limit', () => {
  const base = newRun('adventurer', 0, defaultMeta(), 1);
  assertEq(questionTimeMs(base), B.timeLimitSec(0) * 1000);
  const robot = newRun('robot', 0, defaultMeta(), 1);
  assertEq(questionTimeMs(robot), Math.round(B.timeLimitSec(0) * CHARACTERS.robot.timeMul * 1000));
  for (const d of ['hard', 'hell']) {
    assertEq(questionTimeMs({ ...base, difficulty: d }), Math.round(B.timeLimitSec(0) * DIFFICULTIES[d].timeMul * 1000));
  }
});

function merchantAt(difficulty, char = 'adventurer') {
  let r = newRun(char, 1, defaultMeta(), 11, 'f', difficulty);
  r = startFloor({ ...r, floor: B.merchantFloor });
  r = chooseReward(afterBattle(r, true), null);
  return { ...r, gold: 999, equip: { ...r.equip, weapon: { id: 'iron_sword', potential: null } } };
}
test('difficulty multipliers: merchant prices and the awakening stone', () => {
  const n = merchantAt('normal');
  assertEq(n.status, 'merchant');
  const id = n.merchant.stock[0];
  assertEq(merchantPrice(n, id), Math.max(1, Math.round(priceOf(getItem(id), n.zone))), 'normal unchanged');
  assertEq(awakenCost(n), Math.round(40 * 1.5), 'normal awaken (zone 1) unchanged');
  for (const d of ['hard', 'hell']) {
    const r = { ...n, difficulty: d };
    assertEq(merchantPrice(r, id), Math.max(1, Math.round(priceOf(getItem(id), n.zone) * DIFFICULTIES[d].priceMul)));
    assertEq(awakenCost(r), Math.max(1, Math.round(40 * 1.5 * DIFFICULTIES[d].priceMul)));
  }
});

test('difficulty multipliers: floor heal (hell heals less)', () => {
  const p = { hp: 10, maxHp: 100 };
  assertEq(floorHealPct([]), B.floorHealPct);
  assertEq(floorHealAmount(p, []), 15);
  assertEq(floorHealAmount(p, [], 'hell'), Math.round(100 * B.floorHealPct * DIFFICULTIES.hell.healMul));
  let r = newRun('adventurer', 0, defaultMeta(), 4, 'f', 'hell');
  r = startFloor(r);
  r = afterBattle({ ...r, player: { ...r.player, hp: 5 }, battle: { ...r.battle, player: { ...r.player, hp: 5 } } }, true);
  r = { ...r, player: { ...r.player, hp: 5 } };
  const after = chooseReward(r, null);
  assertEq(after.player.hp, 5 + Math.round(r.player.maxHp * B.floorHealPct * DIFFICULTIES.hell.healMul));
});

test('difficulty points: endRun pays expGained × pointsMul (totalExp raw); normal unchanged', () => {
  const base = { expGained: 41, zonesClearedThisRun: [], zone: 0, floor: 2, status: 'dead' };
  assertEq(endRun(defaultMeta(), base).points, 41);
  assertEq(runPoints(base), 41);
  assertEq(runPoints({ ...base, difficulty: 'hard' }), Math.round(41 * 1.5));
  const m = endRun(defaultMeta(), { ...base, difficulty: 'hell' });
  assertEq(m.points, Math.round(41 * 2.5)); assertEq(m.totalExp, 41);
});

test('difficulty best: deepest zone/floor and clear per difficulty, never lowered', () => {
  let m = defaultMeta();
  m = endRun(m, { expGained: 0, zonesClearedThisRun: [], zone: 1, floor: 3, status: 'dead', difficulty: 'hard' });
  assertEq(m.best, { hard: { zone: 1, floor: 3, cleared: false } });
  m = endRun(m, { expGained: 0, zonesClearedThisRun: [], zone: 0, floor: 5, status: 'dead', difficulty: 'hard' });
  assertEq(m.best.hard, { zone: 1, floor: 3, cleared: false }, 'shallower run keeps the record');
  m = endRun(m, { expGained: 0, zonesClearedThisRun: [0], zone: 2, floor: 1, status: 'dead' });
  assertEq(m.best.normal, { zone: 2, floor: 1, cleared: false }, 'no difficulty = normal');
  m = endRun(m, { expGained: 0, zonesClearedThisRun: [7], zone: 7, floor: 5, status: 'cleared', difficulty: 'hell' });
  assertEq(m.best.hell, { zone: 7, floor: 5, cleared: true });
  assertEq(recordBest(m, { expGained: 0 }), m, 'runs without a position are ignored');
});

// ---- UI ----
const selActions = (o = {}) => ({ setKeys: noop, selChar: noop, selGender: noop, selZone: noop, selDifficulty: noop, startRun: noop, go: noop, ...o });
test('select UI: 3 difficulty buttons with one-line descriptions, preselected, click + D key cycle', () => {
  const root = h('div');
  const picked = [];
  let keys = null;
  select.render(root, { meta: { ...defaultMeta(), lastDifficulty: 'hard' }, sel: { character: 'adventurer', zone: 0, difficulty: 'hard' } },
    selActions({ selDifficulty: (d) => picked.push(d), setKeys: (f) => { keys = f; } }));
  const btns = [...root.querySelectorAll('.diff-btn')];
  assertEq(btns.length, 3);
  assertEq(btns.map(b => b.dataset.diff), ['normal', 'hard', 'hell']);
  assertEq(btns.map(b => b.getAttribute('aria-checked')), ['false', 'true', 'false']);
  assert(btns[0].textContent.includes('보통') && btns[2].textContent.includes('지옥'));
  assert(root.querySelector('.diff-desc').textContent.includes(DIFFICULTIES.hard.desc), 'selected description shown');
  btns[2].click();
  assert(keys({ code: 'KeyD', key: 'd' }) === true);
  assertEq(picked, ['hell', 'hell']);
  assert(root.querySelector('.sticky-cta').textContent.includes('어려움'), 'CTA names the difficulty');
});

const item = { id: 't:1', type: 'reading', prompt: '水', answer: 'みず', gloss: 'water' };
function bRender(difficulty) {
  let r = startFloor(newRun('adventurer', 0, defaultMeta(), 7, 'f', difficulty));
  r = { ...r, battle: { ...r.battle, question: { itemId: item.id, choices: ['みず', 'ひ', 'き', 'つち'], answerIndex: 0 } } };
  const root = h('div');
  battle.render(root, { debug: true, run: r, zones: { 0: { items: [item] } }, meta: { wrongNotes: {} },
    ui: { phase: 'ask', deadline: Date.now() + 10000, limitMs: 10000, feedback: null, toast: null } },
  { setKeys: noop, answer: noop, advance: noop, useHint: noop, useTool: noop, leaveBattle: noop, usePower: noop });
  return root;
}
test('battle UI: a small difficulty badge only on hard / hell', () => {
  assertEq(bRender('normal').querySelector('.hud-diff'), null);
  assert(bRender('hard').querySelector('.hud-diff.diff-hard').textContent.includes('어려움'));
  assert(bRender('hell').querySelector('.hud-diff.diff-hell').textContent.includes('지옥'));
});

test('result UI: difficulty and points multiplier; title: best record per difficulty', () => {
  const run = { ...newRun('adventurer', 0, defaultMeta(), 2, 'f', 'hell'), status: 'dead', expGained: 20, zone: 1, floor: 2 };
  const root = h('div');
  result.render(root, { meta: defaultMeta(), res: { run, wrong: [], newZones: [] } }, { setKeys: noop, playAgain: noop, toTitle: noop });
  const t = root.querySelector('.result-diff').textContent;
  assert(t.includes('지옥') && t.includes('×2.5'), t);
  assert(root.textContent.includes('+50'), 'points earned shown');
  const tr = h('div');
  const meta = { ...defaultMeta(), best: { normal: { zone: 3, floor: 2, cleared: false }, hell: { zone: 7, floor: 5, cleared: true } } };
  title.render(tr, { meta, run: null }, { setKeys: noop, newGame: noop, continueRun: noop, go: noop, cancelNew: noop });
  const rows = [...tr.querySelectorAll('.best-diff li')].map(li => li.textContent);
  assertEq(rows.length, 3);
  assert(rows[0].includes('보통') && rows[0].includes('구역 3'), rows[0]);
  assert(rows[1].includes('어려움') && rows[1].includes('—'), rows[1]);
  assert(rows[2].includes('지옥') && rows[2].includes('정복'), rows[2]);
});

// ---- whole-hit guards and revives on harder modes ----
// One wrong answer against an enemy with atk 20; player extras (barriersLeft, dodgesLeft, revivesLeft, hp) as given.
function wrongHit(difficulty, pl = {}, { owned = [], extra = {}, character = CHARACTERS.adventurer } = {}) {
  const player = { hp: 100, maxHp: 100, atk: 5, revivesLeft: 0, hintsLeft: 0, barriersLeft: 0, dodgesLeft: 0, ...pl };
  let b = { ...startBattle(player, { name: 'x', emoji: '', hp: 500, maxHp: 500, atk: 20, boss: false }), ...extra };
  if (difficulty !== undefined) b.difficulty = difficulty;
  b = setQuestion(b, 'q', { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 });
  return answer(b, 1, { item: { id: 'q', type: 'reading' }, character, ownedItems: owned.map(getPower) });
}
test('difficulty guards: barrier / dodge / aegis block the whole hit on normal, only blockMul of it on hard / hell', () => {
  assertEq(DIFFICULTIES.normal.blockMul, 1);
  assert(DIFFICULTIES.hard.blockMul < 1 && DIFFICULTIES.hell.blockMul < DIFFICULTIES.hard.blockMul);
  for (const d of [undefined, 'normal', 'hard', 'hell']) {
    const leak = Math.round(20 * (1 - difficultyOf(d).blockMul));
    const bar = wrongHit(d, { barriersLeft: 1 });
    assert(bar.result.barrier, `${d} barrier used`); assertEq(bar.battle.player.barriersLeft, 0);
    assertEq(bar.result.damageTaken, leak, `${d} barrier leak`); assertEq(bar.battle.player.hp, 100 - leak);
    const dod = wrongHit(d, { dodgesLeft: 1 });
    assert(dod.result.dodged); assertEq(dod.battle.player.dodgesLeft, 0); assertEq(dod.battle.player.hp, 100 - leak, `${d} dodge`);
    const aeg = wrongHit(d, {}, { owned: ['athena_aegis'], extra: { aegisHits: 2 } });
    assert(aeg.result.aegis); assertEq(aeg.battle.aegisHits, 0, `${d} aegis count resets, the leak is not counted`);
    assertEq(aeg.battle.player.hp, 100 - leak, `${d} aegis`);
  }
  // A leak can still kill (then the normal rescue order applies).
  const dead = wrongHit('hell', { hp: 3, barriersLeft: 1 });
  assert(dead.result.barrier && dead.result.died, 'hell: a barrier leak can be lethal');
  assert(!wrongHit('normal', { hp: 3, barriersLeft: 1 }).result.died, 'normal: never');
});

test('difficulty revives: revive HP and the hell revive cap (skeleton Lv12 bonus); battles carry the run difficulty', () => {
  for (const d of ['normal', 'hard', 'hell']) {
    const r = wrongHit(d, { hp: 5, revivesLeft: 1 });
    assert(r.result.revived); assertEq(r.battle.player.hp, Math.ceil(100 * DIFFICULTIES[d].reviveHp), d);
  }
  assertEq(DIFFICULTIES.normal.reviveHp, 0.5); assertEq(DIFFICULTIES.normal.reviveCap, null);
  // skeleton: 1 revive + 1 at stage 3 (Lv12) — capped to 1 on hell, at the start and on level-up.
  assertEq(newRun('skeleton', 4, defaultMeta(), 1).player.revivesLeft, 2);
  assertEq(newRun('skeleton', 4, defaultMeta(), 1, 'f', 'hell').player.revivesLeft, 1);
  const grow = (d) => { const r = newRun('skeleton', 3, defaultMeta(), 1, 'f', d); return gainExp(r, 10000).player.revivesLeft; };
  assertEq(grow('normal'), 2); assertEq(grow('hard'), 2); assertEq(grow('hell'), 1);
  // startFloor stamps the difficulty on the battle; loaded battles get it from the run.
  assertEq(startFloor(newRun('mage', 0, defaultMeta(), 1, 'f', 'hard')).battle.difficulty, 'hard');
  const run = startFloor(newRun('mage', 0, defaultMeta(), 1, 'f', 'hell'));
  const old = { ...run, battle: { ...run.battle } }; delete old.battle.difficulty;
  assertEq(migrateRun(old).battle.difficulty, 'hell');
});
