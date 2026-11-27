import { B } from '../balance.js';
import { CHARACTERS } from '../characters.js';
import { getItem } from '../items.js';
import { comboCapOf } from '../combat.js';
import { ownedItems } from '../run.js';
import { h, ja, bar, zoneLabel, KIND_ICON, questionHead, promptView, choiceGrid, choiceKey } from '../uikit.js';
import { spriteEl, spriteKeyForCharacter, spriteKeyForEnemy } from '../sprites/index.js';

function solvedForm(item) {
  if (item.type === 'yoji') return ja(String(item.prompt).replace('○', item.answer));
  return h('span', {}, ja(item.prompt), h('span', { class: 'arrow', 'aria-hidden': 'true' }, ' → '), ja(item.answer, 'ans'));
}

const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function render(root, state, actions) {
  const run = state.run || (state.res && state.res.run);
  const ui = state.ui;
  const fb = ui.phase !== 'ask' ? ui.feedback : null;
  const view = fb ? fb.view : run.battle;
  const q = fb ? fb.question : view.question;
  const item = fb ? fb.item : (state.zones[run.zone] && state.zones[run.zone].items.find(i => i.id === q.itemId));
  const ch = CHARACTERS[run.character];
  const { player, enemy } = view;
  const combo = view.combo;
  const comboMul = Math.min(1 + combo * ch.comboBonus, comboCapOf(ch, ownedItems(run)));
  const res = fb && fb.result;

  // ---- HUD ----
  const hud = h('header', { class: 'hud' },
    h('span', { class: 'hud-zone' }, zoneLabel(run.zone)),
    h('span', { class: 'hud-floor' }, run.floor === B.floorsPerZone ? '👑 보스층' : `${run.floor} / ${B.floorsPerZone}층`),
    h('span', { class: 'hud-lv', title: `경험치 ${run.exp} / ${B.expToNext(run.level)}` },
      `Lv ${run.level}`, h('span', { class: 'mini-bar' }, h('span', { style: { width: `${Math.min(100, (run.exp / B.expToNext(run.level)) * 100)}%` } }))),
    h('button', { class: 'btn btn-ghost btn-small hud-leave', onclick: actions.leaveBattle, title: '타이틀로 (자동 저장됨)', 'aria-label': '나가기 (자동 저장됨)' }, '⏸', h('span', { class: 'hide-sm' }, ' 나가기')));

  // ---- arena ----
  // Hits, damage numbers and flashes are transient effects played by fx.js (main.js);
  // the render only carries the lasting state (a killed enemy stays gone).
  const pClass = ['fighter', 'player'];
  const eClass = ['fighter', 'enemy'];
  if (res && res.killed) eClass.push('dead');
  // Level-up / revive / boss entrance get a visual effect; the toast stays for screen readers.
  const fxToast = !!((res && res.revived) || (fb && fb.levelUp) || ui.bossIntro);
  const toastText = res && res.revived ? '💀 부활했다!' : (fb && fb.levelUp ? `⬆️ 레벨 업! Lv ${run.level}` : ui.toast);
  ui.toast = null; // one-shot
  ui.bossIntro = false;

  const enemyKey = spriteKeyForEnemy(enemy.name);
  const heroBody = h('div', { class: 'fx-body', 'data-fx': 'player' },
    spriteEl(spriteKeyForCharacter(run.character), { scale: 3 }));
  const enemyBody = h('div', { class: `fx-body ${enemy.boss ? 'is-boss' : ''}`, 'data-fx': 'enemy' },
    enemyKey ? spriteEl(enemyKey, { scale: 3 }) // old saves: lookup by name, emoji if unknown
      : h('div', { class: `avatar ${enemy.boss ? 'boss' : ''}`, 'aria-hidden': 'true' }, enemy.emoji));
  const t = combo >= 10 ? 3 : combo >= 5 ? 2 : combo >= 3 ? 1 : 0;

  const arena = h('section', { class: 'arena', 'aria-label': '전투' },
    h('div', { class: pClass.join(' ') },
      heroBody,
      h('div', { class: 'f-info' },
        h('div', { class: 'f-name' }, ch.name, player.revivesLeft > 0 ? h('span', { class: 'tag tag-gold', title: '남은 부활' }, `부활 ${player.revivesLeft}`) : null),
        bar(player.hp, player.maxHp, 'hp-player'),
        h('div', { class: 'f-stat' }, `공격 ${player.atk}`))),
    h('div', { class: `combo ${combo >= 3 ? 'hot' : ''} tier-${t} ${combo ? '' : 'is-zero'}`, 'aria-label': `콤보 ${combo}` },
      h('span', { class: 'combo-n' }, combo ? `🔥${combo}` : '—'),
      h('span', { class: 'combo-l' }, combo ? `콤보 ×${comboMul.toFixed(2).replace(/\.?0+$/, '')}` : '콤보')),
    h('div', { class: eClass.join(' ') },
      enemyBody,
      h('div', { class: 'f-info' },
        h('div', { class: 'f-name' }, enemy.boss ? h('span', { class: 'tag tag-boss' }, 'BOSS') : null, enemy.name),
        bar(enemy.hp, enemy.maxHp, 'hp-enemy'),
        h('div', { class: 'f-stat' }, `공격 ${enemy.atk}`))),
    toastText ? h('div', { class: `toast ${fxToast ? 'sr-only' : ''}`, role: 'status' }, toastText) : null);

  // ---- timer ----
  const fill = h('div', { class: 'timer-fill' });
  const secs = h('span', { class: 'timer-secs' });
  const timer = h('div', { class: 'timer', 'aria-hidden': 'true' }, fill, secs);
  if (ui.phase === 'ask') {
    const remain = Math.max(0, ui.deadline - Date.now());
    fill.style.transform = `scaleX(${remain / ui.limitMs})`;
    secs.textContent = `${Math.ceil(remain / 1000)}초`;
    if (remain < ui.limitMs * 0.3) timer.classList.add('low');
    if (!state.debug) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        fill.style.setProperty('transition', `transform ${remain}ms linear`, 'important'); // survives reduced-motion
        fill.style.transform = 'scaleX(0)';
      }));
      const tick = () => {
        if (!secs.isConnected || state.ui !== ui || ui.phase !== 'ask') return;
        const r = Math.max(0, ui.deadline - Date.now());
        secs.textContent = `${Math.ceil(r / 1000)}초`;
        timer.classList.toggle('low', r < ui.limitMs * 0.3);
        setTimeout(tick, 250);
      };
      setTimeout(tick, 250);
    }
  } else {
    timer.classList.add('stopped');
    fill.style.transform = 'scaleX(0)';
  }

  // ---- question ----
  const isNote = fb ? fb.wasWrongNote : (state.meta.wrongNotes[item.id] || 0) > 0;
  const noteChip = isNote ? h('span', { class: 'chip chip-note', title: '전에 틀린 문제' }, ch.wrongNoteBonus > 1 ? `📕 오답노트 ×${ch.wrongNoteBonus}` : '📕 오답노트') : null;
  const card = h('section', { class: `qcard ${fb ? (fb.correct ? 'was-right' : 'was-wrong') : ''}` },
    questionHead(item, noteChip),
    promptView(item));

  const choices = choiceGrid(q.choices, {
    answerIndex: q.answerIndex, chosen: fb ? fb.chosen : null, reveal: !!fb, onPick: actions.answer,
  });

  // ---- feedback ----
  let feedback = null;
  if (fb && fb.correct) {
    feedback = h('div', { class: 'learn-line', role: 'status' },
      h('span', { class: 'ok' }, res.killed ? '✓ 처치!' : '✓ 정답'), ' ', solvedForm(item),
      h('span', { class: 'gloss', lang: 'en' }, item.gloss));
  } else if (fb) {
    const btn = h('button', { class: 'btn btn-primary btn-continue', onclick: actions.advance }, '계속 ', h('kbd', {}, 'Enter'));
    const lines = [];
    if (res.damageDealt > 0) lines.push(`반격으로 ${enemy.name}에게 ${res.damageDealt} 피해`);
    if (res.damageTaken > 0) lines.push(`${enemy.name}에게 ${res.damageTaken} 피해를 입었다`);
    if (res.died) lines.push('쓰러졌다…');
    feedback = h('section', { class: 'fb-panel', role: 'alert' },
      h('div', { class: 'fb-title' }, fb.chosen === null ? '⏰ 시간 초과' : '✗ 오답'),
      h('div', { class: 'fb-answer' }, h('span', { class: 'fb-label' }, '정답'), ja(item.answer, 'ans')),
      h('div', { class: 'fb-row' }, h('span', { class: 'fb-label' }, '문제'), solvedForm(item)),
      h('div', { class: 'fb-row' }, h('span', { class: 'fb-label' }, '뜻(영어)'), h('span', { class: 'gloss', lang: 'en' }, item.gloss)),
      lines.length ? h('p', { class: 'fb-dmg' }, lines.join(' · ')) : null,
      // Timeouts wait for the player (no auto-continue strip); wrong answers continue after 6 s.
      h('div', { class: 'fb-foot' }, btn, fb.chosen === null ? null : h('div', { class: 'auto-bar', 'aria-hidden': 'true' }, h('span', {}))));
    if (!state.debug) requestAnimationFrame(() => { btn.focus({ preventScroll: true }); feedback.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' }); });
  }

  // ---- toolbar ----
  const counts = new Map();
  for (const id of run.tools || []) counts.set(id, (counts.get(id) || 0) + 1);
  const tools = [];
  for (const [id, n] of counts) {
    const it = getItem(id);
    if (!it || it.kind !== 'tool') continue;
    tools.push(h('button', { class: 'btn btn-tool', disabled: !!fb, title: it.desc, onclick: () => actions.useTool(id) },
      KIND_ICON.tool, ' ', it.name, n > 1 ? h('span', { class: 'count' }, `×${n}`) : null));
  }
  const passives = ownedItems(run).map(it =>
    h('span', { class: `passive ${it.rarity === 'rare' ? 'rare' : ''}`, title: `${it.name}: ${it.desc}`, tabindex: '0' }, KIND_ICON[it.kind], ' ', it.name));
  const showHint = ch.hintsPerFloor > 0 || player.hintsLeft > 0;
  const toolbar = h('footer', { class: 'toolbar' },
    h('div', { class: 'tool-row' },
      showHint ? h('button', { class: 'btn btn-tool btn-hint', disabled: !!fb || player.hintsLeft <= 0, onclick: actions.useHint, title: '오답 보기 1개 지우기 (층마다 충전)' },
        '💡 힌트 ', h('span', { class: 'count' }, String(player.hintsLeft)), ' ', h('kbd', {}, 'H')) : null,
      tools,
      !showHint && !tools.length ? h('span', { class: 'note' }, '도구 없음 — 적을 쓰러뜨려 보상을 얻으세요') : null),
    passives.length ? h('div', { class: 'passive-row', 'aria-label': '장착 중' }, passives) : null);

  root.append(h('div', { class: `screen battle-screen ${fb ? 'in-feedback' : ''}` }, hud, arena, timer, card, choices, feedback, toolbar));

  actions.setKeys((e) => {
    if (ui.phase === 'ask') {
      const k = choiceKey(e);
      if (k !== undefined) { actions.answer(k); return true; }
      if (e.code === 'KeyH') { actions.useHint(); return true; }
    } else if (ui.phase === 'feedback' && (e.key === 'Enter' || e.key === ' ')) {
      actions.advance(); return true;
    }
    return false;
  });
}
