// App shell: owns state, screen switching (go), persistence and battle orchestration.
import { B } from './balance.js';
import { CHARACTERS, HUMAN_CLASSES, isGender } from './characters.js';
import { characterAt, evolvedAcross, formName } from './evolution.js';
import { getItem } from './items.js';
import { answer } from './combat.js';
import { loadZone, pickItem, buildChoices } from './question.js';
import { makeRng } from './rng.js';
import { newRun, startFloor, onAnswered, afterBattle, chooseReward, useToolInRun, nextQuestion, useHintInRun, hookItems, equipId, addItem, activatePower, questionTimeMs, SLOTS } from './run.js';
import { buy as shopBuy, leaveMerchant } from './shop.js';
import { spin as slotSpin, evaluate as slotEvaluate, betFor, SYMBOLS } from './slots.js';
import { getPower, POWER_CAP, HERMES_FAST_MUL } from './powers.js';
import { awaken as awakenWeapon, canAwaken, rollPotential, sanitizePotential, weaponOf, GRADES } from './potential.js';
import { defaultMeta, recordAnswer, applyPlacement, endRun, buyUnlock, rememberGender, rememberDifficulty } from './meta.js';
import { isDifficulty } from './difficulty.js';
import { saveMeta, loadMeta, saveRun, loadRun, clearRun, setSaveFailHandler } from './save.js';
import { startTimer, pauseTimer, resumeTimer, isLate, feedbackDelayMs, answerFrac } from './qtimer.js';
import { placementPlan, placementResult } from './placement.js';
import { h, zoneLabel, confirmStep } from './uikit.js';
import * as fx from './fx.js';

import * as title from './ui/title.js';
import * as placement from './ui/placement.js';
import * as select from './ui/select.js';
import * as battle from './ui/battle.js';
import * as reward from './ui/reward.js';
import * as result from './ui/result.js';
import * as credits from './ui/credits.js';
import * as metaShop from './ui/meta_shop.js';
import * as sprites from './ui/sprites.js';
import * as merchant from './ui/merchant.js';
import * as slots from './ui/slots.js';
import * as awakenScreen from './ui/awaken.js';
import { rewardBlock, replacedBy } from './ui/reward.js';
import { spinLocked, SPIN_LOCK_MS } from './ui/slots.js';
import { AWAKEN_LOCK_MS, awakenLocked, awakenLossText } from './ui/awaken.js';
import { pandoraText } from './fx.js';

const SCREENS = { title, placement, select, battle, reward, result, credits, meta_shop: metaShop, sprites, merchant, slots, awaken: awakenScreen };
const root = document.getElementById('app');
const DEBUG = new URLSearchParams(location.search).get('debug');

const state = {
  screen: 'title', debug: !!DEBUG,
  meta: defaultMeta(), run: null,
  zones: {},          // zone -> loaded zone data
  ui: {},             // battle transient: phase, deadline, limitMs, feedback, toast
  pl: null,           // placement transient
  sel: null,          // select transient
  res: null,          // result payload
  confirmNew: false,
  confirmPick: null,  // {screen, id}: an equipment replacement waiting for its second tap (reward / merchant)
  slot: null,         // slot screen transient: {animating, id}
  awk: null,          // awaken screen transient: {animating, id, lockUntil}
  shopToast: null,
};

// ---------- persistence (disabled in debug mode) ----------
const persistMeta = () => { if (!state.debug) saveMeta(state.meta); };
const persistRun = () => { if (!state.debug) { if (state.run) saveRun(state.run); else clearRun(); } };

// One notice per session when the browser refuses to store progress.
let saveWarned = false;
setSaveFailHandler(() => {
  if (saveWarned) return;
  saveWarned = true;
  const n = h('div', { class: 'global-notice', role: 'status' }, '⚠️ 이 환경에서는 진행 상황이 저장되지 않아요');
  document.body.append(n);
  setTimeout(() => n.remove(), 6000);
});

// ---------- timers / keys ----------
let timers = [];
let keyHandler = null;
function later(fn, ms) { if (state.debug) return; timers.push(setTimeout(fn, ms)); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; }

document.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  // Enter/Space on a focused button already clicks it natively.
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.tagName === 'BUTTON') return;
  if (keyHandler && keyHandler(e)) e.preventDefault();
});

function go(screen, payload) {
  clearTimers();
  keyHandler = null;
  state.confirmPick = null;
  state.screen = screen;
  if (payload !== undefined) state.payload = payload;
  render();
  window.scrollTo(0, 0);
}
function render() {
  keyHandler = null;
  fx.cancelAll(); // effects belong to the DOM being replaced
  root.replaceChildren();
  SCREENS[state.screen].render(root, state, actions);
  resumeBossBanner();
}
// A re-render (hint, tool, tab return) must not cut the boss banner short.
const withoutBossIntro = ({ bossIntroUntil, ...rest }) => rest; // feedback must not re-show the banner
function resumeBossBanner() {
  const ui = state.ui, stage = state.screen === 'battle' && arena();
  const left = ui && ui.phase === 'ask' && ui.bossIntroUntil ? ui.bossIntroUntil - Date.now() : 0;
  if (stage && left > 0 && state.run && state.run.battle) fx.resumeBossIntro(stage, state.run.battle.enemy.name, left);
}

function showLoading(msg) {
  clearTimers();
  fx.cancelAll();
  keyHandler = null;
  root.replaceChildren(h('div', { class: 'screen loading-screen' },
    h('div', { class: 'loading-torch', 'aria-hidden': 'true' }, '🔥'),
    h('p', { class: 'loading-text' }, msg)));
}
function showError(msg, retry) {
  fx.cancelAll();
  root.replaceChildren(h('div', { class: 'screen loading-screen' },
    h('div', { class: 'loading-torch', 'aria-hidden': 'true' }, '⚠️'),
    h('p', { class: 'loading-text' }, msg),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', onclick: retry }, '다시 시도'),
      h('button', { class: 'btn', onclick: () => go('title') }, '타이틀로'))));
}

// loadZone caches the in-flight promise, so a prefetch and ensureZone share one fetch.
async function ensureZone(z, msg) {
  if (state.zones[z]) return state.zones[z];
  showLoading(msg || `${zoneLabel(z)} 지도를 펼치는 중…`);
  const data = await loadZone(z);
  state.zones[z] = data;
  return data;
}
const prefetch = (z) => { if (z >= 0 && z <= 7 && !state.zones[z]) loadZone(z).then(d => { state.zones[z] = d; }).catch(() => {}); };

function itemById(id, zoneHint) {
  const look = (z) => state.zones[z] && state.zones[z].items.find(i => i.id === id);
  if (zoneHint !== undefined) { const it = look(zoneHint); if (it) return it; }
  for (const z of Object.keys(state.zones)) { const it = look(z); if (it) return it; }
  return null;
}

// ---------- battle ----------
// Character (robot: by evolution stage) × timeMul hooks × difficulty (run.questionTimeMs).
const timeLimitMs = questionTimeMs;

async function enterBattle() {
  let run = state.run;
  if (!run) return go('title');
  if (run.status === 'reward') return go('reward');
  if (run.status === 'merchant') return go('merchant');
  if (run.status !== 'battle') return finishRun();
  let zd;
  try { zd = await ensureZone(run.zone); } catch (e) { return showError('문제 데이터를 불러오지 못했습니다.', enterBattle); }
  run = state.run;
  let toast = null, bossIntro = false;
  if (!run.battle) {
    run = startFloor(run);
    toast = run.battle.enemy.boss ? `⚠️ 보스 등장 — ${run.battle.enemy.name}` : (run.floor === 1 ? `${zoneLabel(run.zone)} 진입` : `${run.floor}층`);
    bossIntro = !!run.battle.enemy.boss; // only on a fresh floor, never on resume
  }
  const q = run.battle.question;
  if (!q || !itemById(q.itemId, run.zone)) run = nextQuestion({ ...run, battle: { ...run.battle, question: null } }, zd, state.meta.wrongNotes);
  state.run = run;
  persistRun();
  prefetch(run.zone + 1);
  askQuestion(toast, bossIntro);
}

// A pending powerFx.noTimer (영겁의 정적 / 투시의 눈) stops the question clock until the next answer, also after a reload.
const timerStopped = () => !!(state.run && state.run.battle && state.run.battle.powerFx && state.run.battle.powerFx.noTimer);

function askQuestion(toast = null, bossIntro = false) {
  const limitMs = timeLimitMs(state.run);
  const noTimer = timerStopped();
  state.ui = startTimer({ phase: 'ask', limitMs, feedback: null, toast, bossIntro, noTimer }, state.debug ? limitMs * 0.62 : limitMs, Date.now());
  go('battle');
  if (bossIntro) { // visual only; input stays live
    const ms = fx.playBossIntro(arena(), state.run.battle.enemy.name);
    state.ui = { ...state.ui, bossIntroUntil: Date.now() + ms };
  }
  if (noTimer) return;
  if (document.hidden) state.ui = pauseTimer(state.ui, Date.now()); // e.g. advanced while in a background tab
  else armQuestionTimer();
}
function armQuestionTimer() { later(() => onAnswer(null), Math.max(0, state.ui.deadline - Date.now())); }

// A hidden tab pauses the question clock and the wrong-answer auto-continue; both resume on return.
document.addEventListener('visibilitychange', () => {
  if (state.debug || state.screen !== 'battle') return;
  const ui = state.ui;
  if (document.hidden) {
    if (ui.phase === 'ask' && !ui.paused && !ui.noTimer) { clearTimers(); state.ui = pauseTimer(ui, Date.now()); }
    else if (ui.phase === 'feedback' && ui.autoMs && !ui.autoPaused) { clearTimers(); ui.autoPaused = true; }
  } else if (ui.phase === 'ask' && ui.paused) {
    state.ui = resumeTimer(ui, Date.now());
    render();
    armQuestionTimer();
  } else if (ui.phase === 'feedback' && ui.autoPaused) {
    ui.autoPaused = false;
    const bar = root.querySelector('.auto-bar > span'); // restart the countdown strip in sync
    if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
    later(advance, ui.autoMs);
  }
});

function onAnswer(idx) {
  if (state.screen !== 'battle' || state.ui.phase !== 'ask') return;
  const run0 = state.run;
  const q = run0.battle && run0.battle.question;
  if (!q) return;
  if (idx !== null && (idx < 0 || idx >= q.choices.length || q.choices[idx] === null)) return;
  // A click that lands after the bar emptied (e.g. throttled background tab) counts as a timeout.
  if (idx !== null && !state.debug && !state.ui.noTimer && isLate(state.ui, Date.now())) idx = null;
  clearTimers();
  const item = itemById(q.itemId, run0.zone);
  const wasWrongNote = (state.meta.wrongNotes[item.id] || 0) > 0;
  const frac = idx === null ? undefined : answerFrac(state.ui, Date.now());
  const r = answer(run0.battle, idx, {
    item, isWrongNote: wasWrongNote, character: characterAt(run0.character, run0.level), // evolution stage at answer time
    ownedItems: hookItems(run0), powerUses: run0.powerUses, answerFrac: frac,
  });
  // hermes_wings' quick bonus (same rule as its damageMul hook), shown as "질풍!"
  const fast = r.result.correct && (run0.powers || []).includes('hermes_wings') && HERMES_FAST_MUL > 1 && Number.isFinite(frac) && frac <= 0.5;
  const maxHpBefore = run0.battle.player.maxHp;
  const run = onAnswered(run0, r, item);
  const evolved = evolvedAcross(run0.character, run0.level, run.level); // new stage (6 / 12 crossed) or 0
  state.meta = recordAnswer(state.meta, item.id, r.result.correct);
  state.run = run;
  const ended = run.status === 'dead' || run.status === 'cleared';
  persistMeta();
  persistRun();
  if (ended) finishRunNow();
  // Timeouts wait for 계속/Enter (no auto-advance), so an unattended game cannot play itself out.
  const autoMs = feedbackDelayMs(r.result, idx);
  state.ui = {
    ...withoutBossIntro(state.ui), phase: 'feedback', toast: null, autoMs, autoPaused: false,
    feedback: { item, question: q, chosen: idx, correct: r.result.correct, result: r.result, view: r.battle, wasWrongNote, levelUp: run.level > run0.level, evolved, maxHpBefore },
  };
  render();
  playAnswerFx(r.result, r.battle.combo, run.level > run0.level, run.level, run0.powers || [], { fast, maxHpBefore, maxHpAfter: r.battle.player.maxHp,
    evolve: evolved ? { name: CHARACTERS[run.character].name, form: formName(run.character, evolved) } : null });
  if (autoMs !== null) {
    if (document.hidden && !r.result.correct) state.ui.autoPaused = true;
    else later(advance, autoMs);
  }
}

// Effects are visual only and finish inside the auto-advance window (0.8 s, 1.1 s on a kill).
const arena = () => root.querySelector('.arena');
function playAnswerFx(res, combo, levelUp, level, powers, extra = {}) {
  const stage = arena();
  if (!stage) return;
  if (res.correct) fx.playCorrect(stage, { damage: res.damageDealt, combo, killed: res.killed });
  else fx.playWrong(stage, { damage: res.damageTaken, dealt: res.damageDealt, killed: res.killed });
  if (extra.evolve) fx.playEvolve(stage, extra.evolve); // replaces the level-up effect (same window)
  else if (levelUp) fx.playLevelUp(stage, level);
  if (res.revived) fx.playRevive(stage);
  fx.playAnswerExtras(stage, res, { powers, ...extra });
}

// Active power: resolved and saved first, then shown (spirit + effect). run.lastPower is read once and cleared.
function usePower(id) {
  if (state.screen !== 'battle' || state.ui.phase !== 'ask') return;
  const run0 = state.run;
  const next = activatePower(run0, id);
  if (next === run0) return;
  const lp = next.lastPower || { id, damage: 0, killed: false };
  state.run = { ...next, lastPower: null };
  persistRun();
  const p = getPower(id);
  const show = { name: p.name, damage: lp.damage, killed: !!lp.killed, outcome: lp.outcome || null, amount: lp.amount || 0 };
  if (lp.killed) { // fixed_fate / poseidon_wave / pandora_box: the enemy is gone, rewards are rolled; show the strike, then the reward screen
    clearTimers();
    state.ui = { ...withoutBossIntro(state.ui), phase: 'powerkill', toast: `✨ ${p.name} — 처치!`, fxToast: true, noTimer: false, killBy: id };
    render();
    fx.playPower(arena(), id, show);
    later(() => { if (state.screen === 'battle' && state.ui.phase === 'powerkill') go('reward'); }, 1100);
    return;
  }
  if (timerStopped() && !state.ui.noTimer) { clearTimers(); state.ui = { ...state.ui, noTimer: true, paused: false }; }
  state.ui.toast = id === 'pandora_box' ? `📦 ${p.name} — ${pandoraText(show)}` : `✨ 권능 발동 — ${p.name}`;
  state.ui.fxToast = true;
  render();
  fx.playPower(arena(), id, show);
}

function advance() {
  if (state.screen !== 'battle' || state.ui.phase !== 'feedback') return;
  state.ui.phase = 'leaving';
  if (state.res && state.res.pending) return showResult();
  const run = state.run;
  if (run.status === 'reward') return go('reward');
  if (run.status !== 'battle') return showResult();
  state.run = nextQuestion(run, state.zones[run.zone], state.meta.wrongNotes);
  persistRun();
  askQuestion();
}

// End of run: credit meta immediately (so a refresh can't lose or double it), then show the result.
function finishRunNow() {
  const run = state.run;
  const before = state.meta.unlockedZones.slice();
  state.meta = endRun(state.meta, run);
  persistMeta();
  if (!state.debug) clearRun();
  state.res = { run, newZones: state.meta.unlockedZones.filter(z => !before.includes(z)), pending: true };
}
function finishRun() { finishRunNow(); showResult(); }

async function showResult() {
  const res = state.res;
  if (!res) return go('title');
  res.pending = false;
  state.run = null;
  try {
    for (let z = res.run.startZone; z <= res.run.zone; z++) await ensureZone(z, '오답 목록을 정리하는 중…');
  } catch (e) { /* show what we have */ }
  res.wrong = res.run.wrongThisRun.map(id => itemById(id)).filter(Boolean);
  go('result');
}

// ---------- placement ----------
async function plNext() {
  const pl = state.pl;
  if (pl.i >= pl.plan.length) return plFinish();
  const z = pl.plan[pl.i];
  let zd;
  try { zd = await ensureZone(z, '진단 문제를 준비하는 중…'); } catch (e) { return showError('문제 데이터를 불러오지 못했습니다.', plNext); }
  prefetch(z + 1);
  const used = new Set(pl.used);
  const item = pickItem(zd, pl.rng, {}, used);
  pl.used.push(item.id);
  pl.q = { item, zone: z, ...buildChoices(item, pl.rng, 0) };
  pl.phase = 'ask';
  pl.chosen = null;
  go('placement');
}
function plAnswer(idx) {
  const pl = state.pl;
  if (!pl || pl.phase !== 'ask') return;
  const correct = idx !== null && idx === pl.q.answerIndex;
  pl.answers.push({ zone: pl.q.zone, correct });
  pl.phase = 'feedback';
  pl.chosen = idx;
  pl.i += 1;
  // Early stop: two misses in a zone already decide the result.
  const misses = pl.answers.filter(a => a.zone === pl.q.zone && !a.correct).length;
  if (misses >= 2) pl.i = pl.plan.length;
  render();
  later(() => { if (state.pl === pl && pl.phase === 'feedback') plNext(); }, correct ? 650 : 1500);
}
function plFinish() {
  const pl = state.pl;
  pl.result = placementResult(pl.answers);
  state.meta = applyPlacement(state.meta, pl.result);
  persistMeta();
  pl.phase = 'done';
  go('placement');
}

// ---------- actions ----------
const actions = {
  go,
  setKeys(fn) { keyHandler = fn; },

  continueRun() { enterBattle(); },
  newGame() {
    if (state.run && !state.confirmNew) { state.confirmNew = true; return render(); }
    if (state.run) {
      state.meta = endRun(state.meta, state.run); // keep the exp earned so far
      persistMeta();
      state.run = null;
      persistRun();
    }
    state.confirmNew = false;
    if (!state.meta.placementDone) actions.startPlacement();
    else actions.openSelect();
  },
  cancelNew() { state.confirmNew = false; render(); },

  startPlacement() {
    state.pl = { plan: placementPlan(), i: 0, answers: [], used: [], rng: makeRng((Math.random() * 2 ** 32) >>> 0), phase: 'ask', q: null };
    plNext();
  },
  plAnswer,
  plContinue() { if (state.pl && state.pl.phase === 'feedback') plNext(); },
  plSkip() {
    state.meta = applyPlacement(state.meta, 0);
    persistMeta();
    state.pl = null;
    actions.openSelect();
  },
  plDone() { state.pl = null; actions.openSelect(); },

  openSelect() {
    const zones = state.meta.unlockedZones;
    state.sel = state.sel || { character: 'adventurer', zone: Math.max(...zones) };
    state.sel.genders = { ...(state.meta.lastGender || {}), ...(state.sel.genders || {}) };
    if (!zones.includes(state.sel.zone)) state.sel.zone = Math.max(...zones);
    if (!isDifficulty(state.sel.difficulty)) state.sel.difficulty = isDifficulty(state.meta.lastDifficulty) ? state.meta.lastDifficulty : 'normal';
    go('select');
  },
  selChar(id) { state.sel.character = id; render(); },
  selGender(id, g) {
    if (!HUMAN_CLASSES.includes(id) || !isGender(g)) return;
    state.sel.genders = { ...(state.sel.genders || {}), [id]: g };
    state.sel.character = id;
    render();
  },
  selZone(z) { if (state.meta.unlockedZones.includes(z)) { state.sel.zone = z; render(); } },
  selDifficulty(d) { if (isDifficulty(d)) { state.sel.difficulty = d; render(); } },
  startRun() {
    const { character, zone } = state.sel;
    const difficulty = isDifficulty(state.sel.difficulty) ? state.sel.difficulty : 'normal';
    state.res = null;
    const gender = (state.sel.genders || {})[character] || (state.meta.lastGender || {})[character] || 'f';
    state.meta = rememberDifficulty(rememberGender(state.meta, character, gender), difficulty);
    persistMeta();
    state.run = newRun(character, zone, state.meta, (Math.random() * 2 ** 32) >>> 0, gender, difficulty);
    persistRun();
    enterBattle();
  },

  answer: onAnswer,
  advance() {
    if (state.ui.phase === 'feedback') { clearTimers(); advance(); }
    else if (state.ui.phase === 'powerkill' && state.screen === 'battle') go('reward');
  },
  usePower,
  useHint() {
    if (state.ui.phase !== 'ask') return;
    const next = useHintInRun(state.run);
    if (next === state.run) return;
    state.run = next; persistRun(); render();
  },
  useTool(id) {
    if (state.ui.phase !== 'ask') return;
    const next = useToolInRun(state.run, id);
    if (next === state.run) return;
    state.run = next;
    if (!next.battle.question) { // skip scroll: fresh question, fresh timer
      state.run = nextQuestion(next, state.zones[next.zone], state.meta.wrongNotes);
      persistRun();
      return askQuestion('⏭️ 문제를 건너뛰었다');
    }
    persistRun();
    const it = getItem(id);
    state.ui.toast = it.use && it.desc.includes('회복') ? `${it.name} — 체력 회복` : `${it.name} 사용`;
    render();
  },
  leaveBattle() { if (state.res && state.res.pending) return showResult(); go('title'); },

  chooseReward(id) {
    if (!state.run || state.run.status !== 'reward') return;
    const it = id === null ? null : getItem(id);
    if (it && rewardBlock(state.run, it)) return;
    // Replacing equipped gear takes a second tap on the same card.
    if (it && replacedBy(state.run, it)) {
      const step = confirmStep(state.confirmPick, 'reward', id, Date.now());
      if (step === 'wait') return;
      if (step === 'ask') { state.confirmPick = { screen: 'reward', id, at: Date.now() }; return render(); }
    }
    state.confirmPick = null;
    let next;
    try { next = chooseReward(state.run, id); } catch (e) { return; }
    state.run = next;
    persistRun();
    if (next.status === 'cleared') return finishRun();
    enterBattle();
  },

  cancelPick() { state.confirmPick = null; render(); },

  // ---- merchant / slots (every change is saved before anything is shown) ----
  shopBuy(id) {
    const run = state.run;
    if (!run || run.status !== 'merchant') return;
    const it = getItem(id);
    if (!it) return;
    const replacing = SLOTS.includes(it.kind) && equipId(run, it.kind);
    if (replacing) {
      const step = confirmStep(state.confirmPick, 'merchant', id, Date.now());
      if (step === 'wait') return;
      if (step === 'ask') { state.confirmPick = { screen: 'merchant', id, at: Date.now() }; return render(); }
    }
    state.confirmPick = null;
    const next = shopBuy(run, id);
    if (next === run) return render();
    state.run = next;
    persistRun();
    state.shopToast = `구입 완료: ${it.name} (💰 −${run.gold - next.gold})`;
    render();
  },
  openSlots() { if (state.run && state.run.status === 'merchant') { state.slot = null; go('slots'); } },
  closeSlots() { state.slot = null; if (state.run && state.run.status === 'merchant') go('merchant'); },
  // ⏸ 나가기 on the merchant / slot screens: the run (incl. a spin's result) is already saved; 이어하기 returns here.
  leaveToTitle() { state.slot = null; state.awk = null; state.confirmPick = null; go('title'); },
  // ---- awakening stone: resolved and saved first (potential.awaken), then animated from merchant.lastAwaken ----
  openAwaken() { if (state.run && state.run.status === 'merchant') { state.awk = null; go('awaken'); } },
  closeAwaken() { state.awk = null; if (state.run && state.run.status === 'merchant') go('merchant'); },
  awaken() {
    const run = state.run;
    if (!run || run.status !== 'merchant' || state.screen !== 'awaken' || awakenLocked(state.awk, Date.now()) || canAwaken(run) !== null) return;
    // A triple resonance / legendary potential is only rerolled on a second tap (confirmStep, like replacements).
    if (awakenLossText((weaponOf(run) || {}).potential)) {
      const step = confirmStep(state.confirmPick, 'awaken', 'stone', Date.now());
      if (step === 'wait') return;
      if (step === 'ask') { state.confirmPick = { screen: 'awaken', id: 'stone', at: Date.now() }; return render(); }
    }
    state.confirmPick = null;
    const next = awakenWeapon(run);
    if (next === run) return;
    state.run = next;
    persistRun(); // the new potential and the price are stored before anything moves
    state.awk = { animating: !fx.prefersReducedMotion(), id: Date.now(), lockUntil: Date.now() + AWAKEN_LOCK_MS };
    render();
  },
  awakenDone(id) {
    if (!state.awk || (id !== undefined && state.awk.id !== id)) return;
    state.awk = { ...state.awk, animating: false };
    if (state.screen === 'awaken') render();
  },
  spin(fraction) {
    const run = state.run;
    if (!run || run.status !== 'merchant' || state.screen !== 'slots' || spinLocked(state.slot, Date.now())) return;
    const next = slotSpin(run, fraction);
    if (next === run) return;
    state.run = next;
    persistRun(); // result, payout and spins left are stored before the reels move
    state.slot = { animating: !fx.prefersReducedMotion(), id: Date.now(), lockUntil: Date.now() + SPIN_LOCK_MS };
    render();
  },
  slotDone() { // reels stopped (or the reduced-motion lock passed): show the result / re-enable the bets
    if (!state.slot) return;
    state.slot = { ...state.slot, animating: false };
    if (state.screen === 'slots') render();
  },
  leaveShop() {
    if (!state.run || state.run.status !== 'merchant') return;
    state.slot = null;
    state.run = leaveMerchant(state.run);
    persistRun();
    enterBattle();
  },

  buy(id) { state.meta = buyUnlock(state.meta, id); persistMeta(); render(); },
  playAgain() { state.res = null; actions.openSelect(); },
  toTitle() { state.res = null; state.confirmNew = false; go('title'); },
};

// ---------- debug fixtures (never persisted) ----------
// A fixed potential of `grade` (seeded roll), or the triple resonance (3 legendary attack lines).
function debugPotential(grade, resonance = false, seed = 7) {
  if (resonance) return sanitizePotential({ grade: 'legendary', lines: [0, 1, 2].map(() => ({ type: 'atk_pct', grade: 'legendary' })) });
  return rollPotential(makeRng(seed), grade);
}
async function debugBoot(screen) {
  const p = new URLSearchParams(location.search);
  const zone = Math.max(0, Math.min(7, Number(p.get('zone') ?? 6) || 0));
  const allZones = [0, 1, 2, 3, 4, 5, 6, 7];
  state.meta = { ...defaultMeta(), points: 75, totalExp: 240, unlockedZones: allZones.slice(0, 7), placementDone: true, unlocks: ['start_potion'], wrongNotes: { x: 2, y: 1 },
    best: { normal: { zone: 4, floor: 2, cleared: false }, hard: { zone: 1, floor: 5, cleared: false } } };
  const mkRun = () => {
    let r = newRun(p.get('char') || (p.get('fx') === 'revive' ? 'skeleton' : 'robot'), zone, state.meta, 42, p.get('gender') || 'f', p.get('diff') || 'normal'); // &diff=hard|hell
    r = { ...r, floor: Number(p.get('floor') || 3), gold: Number(p.get('gold') || 120) };
    for (const id of ['iron_sword', 'potion', 'eraser', 'hourglass', 'leather_armor', 'lucky_coin']) r = addItem(r, id);
    // &power=<id>[,<id>]: owned powers, ready to use
    for (const id of (p.get('power') || '').split(',').filter(Boolean)) r = addItem(r, id);
    // &potential=<grade>: the equipped weapon carries a potential of that grade (&res=1: triple resonance)
    if (GRADES.includes(p.get('potential'))) r = addItem(r, 'iron_sword', debugPotential(p.get('potential'), p.get('res') === '1'));
    return r;
  };
  // A run standing at the merchant after floor B.merchantFloor (the real reward -> merchant path).
  const mkMerchantRun = async () => {
    const r = startFloor({ ...mkRun(), floor: B.merchantFloor });
    return chooseReward({ ...afterBattle(r, true), gold: Number(p.get('gold') || 120) }, null);
  };
  if (screen === 'title') { state.run = mkRun(); return go('title'); }
  if (screen === 'select') { state.sel = { character: p.get('char') || 'skeleton', zone: 6, difficulty: isDifficulty(p.get('diff')) ? p.get('diff') : 'normal', genders: p.get('gender') ? { [p.get('char') || 'skeleton']: p.get('gender') } : {} }; return go('select'); }
  if (screen === 'merchant') {
    let r = await mkMerchantRun();
    // &potential=<grade>: the equipped weapon (mkRun) and the first weapon in stock carry a potential of that grade
    if (GRADES.includes(p.get('potential'))) {
      const wid = r.merchant.stock.find(id => getItem(id).kind === 'weapon') || 'reading_blade';
      const stock = r.merchant.stock.includes(wid) ? r.merchant.stock : [wid, ...r.merchant.stock.slice(1)];
      r = { ...r, merchant: { ...r.merchant, stock, stockPotentials: { [wid]: debugPotential(p.get('potential'), false, 9) } } };
    }
    state.run = r;
    return go('merchant');
  }
  if (screen === 'awaken') {
    // A merchant run with an epic weapon; &result=gradeup|resonance|plain shows that stored last result,
    // &anim=1 replays its animation (&motion=reduce: reduced motion). Nothing is rolled or saved.
    let r = await mkMerchantRun();
    if (!p.get('gold')) r = { ...r, gold: 500 };
    const before = debugPotential('epic');
    const result = p.get('result');
    let after = before, la = null;
    if (result === 'gradeup') after = debugPotential('unique', false, 12);
    else if (result === 'resonance') after = debugPotential('legendary', true);
    else if (result === 'plain') after = debugPotential('epic', false, 21);
    if (result) la = { before: result === 'resonance' ? debugPotential('unique', false, 5) : before, after, gradeUp: result !== 'plain', resonance: result === 'resonance' };
    r = addItem(r, 'iron_sword', after);
    r = { ...r, merchant: { ...r.merchant, lastAwaken: la, awakenCount: la ? 1 : 0 } };
    state.run = r;
    if (p.get('motion') === 'reduce') fx.setReducedMotion(true);
    state.awk = la && p.get('anim') ? { animating: !fx.prefersReducedMotion(), id: Date.now(), lockUntil: Date.now() + AWAKEN_LOCK_MS } : null;
    return go('awaken');
  }
  if (screen === 'slots') {
    // &spin=<sym,sym,sym> shows that result as the last spin (a jackpot grants a power like a real spin would).
    let r = await mkMerchantRun();
    const reels = (p.get('spin') || '').split(',');
    if (reels.length === 3 && reels.every(s => SYMBOLS.includes(s))) {
      const bet = betFor(r.gold, 0.25);
      const { kind, mul } = slotEvaluate(reels);
      const power = kind === 'jackpot' && (r.powers || []).length < POWER_CAP ? ['eternal_hush', 'mirror_knight', 'fixed_fate'].find(id => !(r.powers || []).includes(id)) : null;
      const payout = power ? 0 : Math.floor(bet * mul);
      if (power) r = addItem(r, power);
      r = { ...r, gold: r.gold - bet + payout, merchant: { ...r.merchant, spinsLeft: r.merchant.spinsLeft - 1, lastSpin: { reels, bet, payout, power } } };
    }
    state.run = r;
    return go('slots');
  }
  if (screen === 'credits' || screen === 'meta_shop' || screen === 'sprites') return go(screen);
  if (screen === 'placement') {
    actions.startPlacement();
    return;
  }
  const zd = await ensureZone(zone);
  let r = startFloor(mkRun());
  r = nextQuestion(r, zd, {});
  if (screen === 'battle') {
    r = { ...r, battle: { ...r.battle, combo: 4, enemy: { ...r.battle.enemy, hp: Math.ceil(r.battle.enemy.maxHp * 0.55) } } };
    // Greek passives are staged so one &fb answer shows them: aegis blocks the next hit, 2 burn stacks,
    // hades_pact with &fb=wrong falls at 1 HP (&petrify=<n>: the enemy starts petrified).
    const owns = (id) => (r.powers || []).includes(id);
    if (owns('athena_aegis')) r = { ...r, battle: { ...r.battle, aegisHits: 2 } };
    if (owns('prometheus_fire')) r = { ...r, battle: { ...r.battle, burnStacks: 2 } };
    if (p.get('petrify')) r = { ...r, battle: { ...r.battle, petrifyTurns: Number(p.get('petrify')) || 0 } };
    if (owns('hades_pact') && (p.get('fb') === 'wrong' || p.get('fb') === 'timeout')) {
      r = { ...r, battle: { ...r.battle, player: { ...r.battle.player, hp: 1 } } };
    }
    // &outcome=<kill|heal|gold|curse> with &use=pandora_box: pick a run rng state that rolls that outcome
    if (p.get('outcome') && owns('pandora_box')) {
      for (let s = 1; s < 500; s++) {
        const t = activatePower({ ...r, rngState: s }, 'pandora_box');
        if (t.lastPower && t.lastPower.outcome === p.get('outcome')) { r = { ...r, rngState: s }; break; }
      }
    }
    if (p.get('fx')) return debugFx(p.get('fx'), r, zd, p);
    state.run = r;
    askQuestion();
    // &use=<power id> activates it once; &hold=1 keeps the effect nodes (of &use and &fb), &motion=reduce shows them still
    if (p.get('motion') === 'reduce') fx.setReducedMotion(true);
    if (p.get('hold')) fx.setScheduler({ set: () => 0, clear: () => {} });
    if (p.get('use')) usePower(p.get('use'));
    const fb = p.get('fb');
    if (fb) {
      const q = state.run.battle.question;
      onAnswer(fb === 'timeout' ? null : fb === 'right' ? q.answerIndex : (q.answerIndex + 1) % 4);
    }
    return;
  }
  if (screen === 'reward') {
    state.run = afterBattle(r, true);
    // &legendary=<id>: the first card becomes that power (default thousand_fists); &confirm=1 pre-taps a slot card
    // &potential=<grade>: the first card becomes a weapon carrying that potential (&res=1: triple resonance)
    if (GRADES.includes(p.get('potential'))) {
      const wid = 'reading_blade';
      state.run = { ...state.run, pendingRewards: [wid, ...state.run.pendingRewards.filter(x => x !== wid).slice(0, 2)],
        pendingPotentials: { [wid]: debugPotential(p.get('potential'), p.get('res') === '1', 8) } };
    }
    if (p.get('legendary') !== null) {
      const id = getPower(p.get('legendary')) ? p.get('legendary') : 'thousand_fists';
      state.run = { ...state.run, pendingRewards: [id, 'chain_armor', ...state.run.pendingRewards.filter(x => x !== id && x !== 'chain_armor').slice(0, 1)] };
    }
    go('reward');
    if (p.get('confirm')) { const slot = state.run.pendingRewards.find(x => replacedBy(state.run, getItem(x))); if (slot) actions.chooseReward(slot); }
    return;
  }
  if (screen === 'result') {
    const wrong = zd.items.slice(0, 6).map(i => i.id);
    state.run = { ...r, status: p.get('status') === 'cleared' ? 'cleared' : 'dead', battle: null, wrongThisRun: wrong, expGained: 132, zonesClearedThisRun: [zone], startZone: zone };
    finishRun();
    return;
  }
  go('title');
}

// ?debug=battle&fx=<correct|combo|kill|wrong|timeout|levelup|evolve|revive|boss> replays one effect through the
// real answer path every 2.6 s. &freeze=<ms> instead plays it once and pauses everything <ms> after it
// starts (for mid-effect screenshots); &delay=<ms> waits before playing; &motion=reduce forces reduced motion.
function debugFx(name, base, zd, p) {
  let frozen = false;
  fx.setScheduler({ set: (fn, ms) => setTimeout(() => { if (!frozen) fn(); }, ms), clear: (id) => clearTimeout(id) });
  if (p.get('motion') === 'reduce') fx.setReducedMotion(true);
  const play = () => {
    const b = base.battle;
    let r = { ...base, battle: { ...b, enemy: { ...b.enemy, hp: b.enemy.maxHp } } }; // survives one hit
    if (name === 'kill') r = { ...r, battle: { ...r.battle, enemy: { ...b.enemy, hp: 1 } } };
    if (name === 'combo') r = { ...r, battle: { ...r.battle, combo: 9 } };
    if (name === 'levelup') r = { ...r, exp: B.expToNext(r.level) - 1 };
    if (name === 'evolve') r = { ...r, level: 5, exp: B.expToNext(5) - 1 }; // &char=skeleton|slime_hero|robot: Lv5 → 6
    if (name === 'revive') r = { ...r, battle: { ...r.battle, player: { ...b.player, hp: 1, revivesLeft: 1 }, enemy: { ...r.battle.enemy, atk: 999 } } };
    if (name === 'boss') {
      state.run = nextQuestion(startFloor({ ...base, battle: null, floor: B.floorsPerZone }), zd, {});
      return askQuestion(`⚠️ 보스 등장 — ${state.run.battle.enemy.name}`, true);
    }
    state.run = r;
    askQuestion();
    const q = state.run.battle.question;
    onAnswer(name === 'timeout' ? null : (name === 'wrong' || name === 'revive') ? (q.answerIndex + 1) % 4 : q.answerIndex);
  };
  const delay = Number(p.get('delay') || 300);
  const freeze = p.get('freeze');
  state.run = base;
  askQuestion();
  // Headless screenshots run on virtual time where CSS animations may not tick, so the freeze seeks
  // each animation to the time since its element (or class) appeared, then pauses it.
  // own class change wins; otherwise the nearest inserted ancestor (ancestors' class changes are ignored)
  const born = new WeakMap(), classed = new WeakMap();
  new MutationObserver((list) => {
    const t = performance.now();
    for (const m of list) {
      if (m.type === 'attributes') classed.set(m.target, t);
      else m.addedNodes.forEach(n => born.set(n, t));
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  setTimeout(() => {
    play();
    if (freeze === null) { setInterval(play, 2600); return; }
    setTimeout(() => {
      frozen = true;
      const now = performance.now();
      for (const a of document.getAnimations()) {
        let el = a.effect && a.effect.target;
        let t = el && classed.has(el) ? classed.get(el) : null;
        while (el && t === null) { if (born.has(el)) t = born.get(el); el = el.parentElement; }
        a.pause();
        if (t !== null) a.currentTime = Math.max(0, now - t);
      }
    }, Number(freeze));
  }, delay);
}

// ---------- boot ----------
function boot() {
  if (DEBUG) {
    debugBoot(DEBUG).catch(e => showError(`debug: ${e.message}`, () => location.reload()));
    return;
  }
  state.meta = loadMeta();
  state.run = loadRun();
  if (state.run && !['battle', 'reward', 'merchant'].includes(state.run.status)) {
    // A finished run that was never credited (should not happen): credit and drop it.
    state.meta = endRun(state.meta, state.run);
    persistMeta();
    state.run = null;
    persistRun();
  }
  go('title');
}
boot();
