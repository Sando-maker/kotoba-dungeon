import { B } from '../balance.js';
import { CHARACTERS } from '../characters.js';
import { getItem } from '../items.js';
import { comboCapOf } from '../combat.js';
import { hookItems, equipId, weaponOf, SLOTS } from '../run.js';
import { getPower, powerUsesLeft } from '../powers.js';
import { h, ja, bar, zoneLabel, ZONES, KIND_ICON, questionHead, promptView, choiceGrid, choiceKey } from '../uikit.js';
import { spriteEl, spriteKeyForEnemy, spriteKeyForPower } from '../sprites/index.js';
import { runHeroEl } from './hero.js';
import { characterAt, evolutionStage, formName, isEvolving } from '../evolution.js';
import { potentialText, potentialBlock, gradePill } from './potential_view.js';
import { isTripleResonance } from '../potential.js';
import { difficultyOf } from '../difficulty.js';

const SLOT_NAME = { weapon: '무기', armor: '방어구', accessory: '장신구' };
// The powerkill phase's line, by the power that killed (ui.killBy).
const KILL_LINE = { fixed_fate: '운명이 정해졌다.', poseidon_wave: '해일이 적을 삼켰다.', pandora_box: '상자 속 재앙이 적을 덮쳤다.' };

function solvedForm(item) {
  if (item.type === 'yoji') return ja(String(item.prompt).replace('○', item.answer));
  return h('span', {}, ja(item.prompt), h('span', { class: 'arrow', 'aria-hidden': 'true' }, ' → '), ja(item.answer, 'ans'));
}

const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function render(root, state, actions) {
  const run = state.run || (state.res && state.res.run);
  const ui = state.ui;
  // phases: ask | feedback | leaving | powerkill (an active power killed the enemy: no answer feedback)
  const locked = ui.phase === 'powerkill';
  const fb = ui.phase !== 'ask' && !locked ? ui.feedback : null;
  const busy = !!fb || locked;
  const view = fb ? fb.view : run.battle;
  const q = fb ? fb.question : view.question;
  const item = fb ? fb.item : (state.zones[run.zone] && state.zones[run.zone].items.find(i => i.id === q.itemId));
  const ch = characterAt(run.character, run.level); // stage abilities (evolution.js)
  const stage = evolutionStage(run.character, run.level);
  const heroName = formName(run.character, stage); // evolving characters show their current form
  const { player, enemy } = view;
  const combo = view.combo;
  const comboMul = Math.min(1 + combo * ch.comboBonus, comboCapOf(ch, hookItems(run)));
  const res = fb && fb.result;

  // ---- HUD ----
  const diff = difficultyOf(run.difficulty); // a small badge on hard / hell only
  const hud = h('header', { class: 'hud' },
    diff.id === 'normal' ? null : h('span', { class: `hud-diff diff-${diff.id}`, title: `난이도 ${diff.name}: ${diff.desc}` },
      h('span', { 'aria-hidden': 'true' }, diff.icon), diff.name),
    h('span', { class: 'hud-zone', title: zoneLabel(run.zone) }, h('span', { class: 'hide-sm' }, `구역 ${run.zone} · `), ZONES[run.zone] ? ZONES[run.zone].short : '?'),
    h('span', { class: 'hud-floor' }, run.floor === B.floorsPerZone ? '👑 보스층' : `${run.floor} / ${B.floorsPerZone}층`),
    h('span', { class: 'hud-gold', title: '골드', 'aria-label': `골드 ${run.gold || 0}` }, '💰 ', String(run.gold || 0)),
    h('span', { class: 'hud-lv', title: `경험치 ${run.exp} / ${B.expToNext(run.level)}` },
      `Lv ${run.level}`, h('span', { class: 'mini-bar' }, h('span', { style: { width: `${Math.min(100, (run.exp / B.expToNext(run.level)) * 100)}%` } }))),
    h('button', { class: 'btn btn-ghost btn-small hud-leave', onclick: actions.leaveBattle, title: '타이틀로 (자동 저장됨)', 'aria-label': '나가기 (자동 저장됨)' }, '⏸', h('span', { class: 'hide-sm' }, ' 나가기')));

  // ---- arena ----
  // Hits, damage numbers and flashes are transient effects played by fx.js (main.js);
  // the render only carries the lasting state (a killed enemy stays gone).
  const pClass = ['fighter', 'player'];
  const eClass = ['fighter', 'enemy'];
  if ((res && res.killed) || locked) eClass.push('dead');
  const petrify = Number.isInteger(view.petrifyTurns) ? view.petrifyTurns : 0;
  const burn = Number.isInteger(view.burnStacks) ? view.burnStacks : 0;
  if (petrify > 0 && enemy.hp > 0) eClass.push('is-petrified');
  // Level-up / revive / boss entrance get a visual effect; the toast stays for screen readers.
  const fxToast = !!((res && res.revived) || (fb && fb.levelUp) || ui.bossIntro || ui.fxToast);
  const toastText = res && res.revived ? '💀 부활했다!'
    : (fb && fb.evolved ? `✨ ${CHARACTERS[run.character].name} 진화! → ${formName(run.character, fb.evolved)} (Lv ${run.level})`
      : (fb && fb.levelUp ? `⬆️ 레벨 업! Lv ${run.level}` : ui.toast));
  ui.toast = null; // one-shot
  ui.bossIntro = false;
  ui.fxToast = false;
  // Pending power effects (activated, consumed by the next answer) stay visible as badges, also after a skip.
  const pfx = !fb && view.powerFx ? view.powerFx : {};
  const pending = [];
  if (pfx.hush) pending.push(h('span', { class: 'tag tag-power', title: '영겁의 정적: 이번 정답은 공격이 한 번 더' }, '⏸', h('span', { class: 'hide-xs' }, ' 정적')));
  if (pfx.erased) pending.push(h('span', { class: 'tag tag-power', title: '공백의 순간: 다음 답에서 적의 공격을 피한다' }, '◌', h('span', { class: 'hide-xs' }, ' 공백')));
  if (pfx.noTimer && !pfx.hush) pending.push(h('span', { class: 'tag tag-power', title: '투시의 눈: 이번 문제는 시간 제한 없음' }, '👁', h('span', { class: 'hide-xs' }, ' 투시')));
  const bombs = Number.isInteger(view.bombs) ? view.bombs : 0;
  const noTimer = ui.phase === 'ask' && !!(ui.noTimer || pfx.noTimer);
  const enemyKey = spriteKeyForEnemy(enemy.name);
  const heroBody = h('div', { class: 'fx-body', 'data-fx': 'player' },
    runHeroEl(run, { scale: 2 })); // 48×48 → 96px (phones: also ×2); evolved form from run.level
  const enemyBody = h('div', { class: `fx-body ${enemy.boss ? 'is-boss' : ''}`, 'data-fx': 'enemy' },
    enemyKey ? spriteEl(enemyKey, { scale: 3 }) // old saves: lookup by name, emoji if unknown
      : h('div', { class: `avatar ${enemy.boss ? 'boss' : ''}`, 'aria-hidden': 'true' }, enemy.emoji));
  // Per-zone character charges (mage barrier / rogue dodge) and slime absorb stacks, shown like the revive tag.
  const charge = (n, label, icon, title) => (n > 0 ? h('span', { class: 'tag tag-gold', title, 'aria-label': `${title} ${n}` },
    h('span', { class: 'hide-xs' }, `${label} `), h('span', { class: 'show-xs', 'aria-hidden': 'true' }, icon), String(n)) : null);
  const t = combo >= 10 ? 3 : combo >= 5 ? 2 : combo >= 3 ? 1 : 0;

  const arena = h('section', { class: 'arena', 'aria-label': '전투', 'data-zone': String(Math.max(0, Math.min(7, run.zone | 0))) },
    h('div', { class: pClass.join(' ') },
      heroBody,
      h('div', { class: 'f-info' },
        h('div', { class: 'f-name' }, h('span', { class: 'f-hero', title: isEvolving(run.character) ? `${ch.name} · ${stage}단계 (Lv 6·12에 진화)` : null }, heroName), player.revivesLeft > 0 ? h('span', { class: 'tag tag-gold', title: '남은 부활', 'aria-label': `남은 부활 ${player.revivesLeft}` }, h('span', { class: 'hide-xs' }, '부활 '), h('span', { class: 'show-xs', 'aria-hidden': 'true' }, '💀'), String(player.revivesLeft)) : null,
          charge(player.barriersLeft, '방벽', '🛡', '이번 구역에 남은 마력 방벽'), charge(player.dodgesLeft, '회피', '💨', '이번 구역에 남은 회피'),
          charge(Number.isInteger(view.absorbStacks) ? view.absorbStacks : 0, '흡수', '🟢', `흡수 중첩 (다음 정답 데미지 +${Math.round((ch.absorbMul || 0) * 100)}%씩)`), pending),
        bar(player.hp, player.maxHp, 'hp-player'),
        h('div', { class: 'f-stat' }, `공격 ${player.atk}`))),
    h('div', { class: `combo ${combo >= 3 ? 'hot' : ''} tier-${t} ${combo ? '' : 'is-zero'}`, 'aria-label': `콤보 ${combo}` },
      h('span', { class: 'combo-n' }, combo ? `🔥${combo}` : '—'),
      h('span', { class: 'combo-l' }, combo ? `콤보 ×${comboMul.toFixed(2).replace(/\.?0+$/, '')}` : '콤보')),
    h('div', { class: eClass.join(' ') },
      enemyBody,
      h('div', { class: 'f-info' },
        h('div', { class: 'f-name' },
          petrify > 0 && enemy.hp > 0 ? h('span', { class: 'tag tag-stone', title: `메두사의 시선: ${petrify}번의 답 동안 적이 공격하지 못한다`, 'aria-label': `석화 ${petrify}` }, '🗿', h('span', { class: 'hide-xs' }, ' 석화'), ` ${petrify}`) : null,
          burn > 0 && enemy.hp > 0 ? h('span', { class: 'tag tag-burn', title: `프로메테우스의 불: 화상 ${burn}겹 — 답할 때마다 피해`, 'aria-label': `화상 ${burn}겹` }, `🔥${burn}`) : null,
          bombs > 0 ? h('span', { class: 'tag tag-bomb', title: `설치된 폭탄 ${bombs}개 — 다음 정답 때 폭발` }, `💣×${bombs}`) : null,
          enemy.boss ? h('span', { class: 'tag tag-boss' }, 'BOSS') : null, enemy.name),
        bar(enemy.hp, enemy.maxHp, 'hp-enemy'),
        h('div', { class: 'f-stat' }, `공격 ${enemy.atk}`))),
    toastText ? h('div', { class: `toast ${fxToast ? 'sr-only' : ''}`, role: 'status' }, toastText) : null);

  // ---- timer ----
  const fill = h('div', { class: 'timer-fill' });
  const secs = h('span', { class: 'timer-secs' });
  const timer = h('div', { class: 'timer', 'aria-hidden': 'true' }, fill, secs);
  if (noTimer) {
    timer.classList.add('frozen');
    fill.style.transform = 'scaleX(1)';
    secs.textContent = '⏸ 시간 정지';
  } else if (ui.phase === 'ask') {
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
    answerIndex: q.answerIndex, chosen: fb ? fb.chosen : null, reveal: !!fb, onPick: actions.answer, disabled: locked,
  });

  // ---- feedback ----
  let feedback = null;
  if (locked) {
    const btn = h('button', { class: 'btn btn-primary btn-continue', onclick: actions.advance }, '보상 받기 ', h('kbd', {}, 'Enter'));
    feedback = h('section', { class: 'learn-line power-line', role: 'status' },
      h('span', { class: 'ok' }, `✨ ${enemy.name} 처치!`), h('span', {}, KILL_LINE[ui.killBy] || KILL_LINE.fixed_fate), btn);
  } else if (fb && fb.correct) {
    feedback = h('div', { class: 'learn-line', role: 'status' },
      h('span', { class: 'ok' }, res.killed ? '✓ 처치!' : '✓ 정답'), ' ', solvedForm(item),
      h('span', { class: 'gloss', lang: 'en' }, item.gloss));
  } else if (fb) {
    const btn = h('button', { class: 'btn btn-primary btn-continue', onclick: actions.advance }, '계속 ', h('kbd', {}, 'Enter'));
    const lines = [];
    const counter = res.damageDealt - (res.burn || 0) - (res.reflected || 0); // burn / reflect get their own lines
    if (counter > 0) lines.push(`반격으로 ${enemy.name}에게 ${counter} 피해`);
    if (res.evaded || res.dodged) lines.push(`${enemy.name}의 공격을 피했다`);
    if (res.barrier) lines.push('마력 방벽이 공격을 막았다');
    if (res.aegis) lines.push('아테나의 방패가 공격을 막았다');
    if (res.petrified && !res.damageTaken && !res.killed) lines.push(`돌이 된 ${enemy.name}은(는) 공격하지 못했다`);
    if (res.burn > 0) lines.push(`화상으로 ${res.burn} 피해`);
    if (res.damageTaken > 0) lines.push(`${enemy.name}에게 ${res.damageTaken} 피해를 입었다`);
    if (res.reflected > 0) lines.push(`${res.reflected} 피해를 되돌려줬다`);
    if (res.endured) lines.push('불사의 맹세로 버텼다');
    if (res.rewound) lines.push('시계바늘이 되감겼다');
    if (res.hades) lines.push(`하데스의 계약으로 되살아났다 (최대 체력 ${fb.maxHpBefore || '?'} → ${player.maxHp})`);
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

  // ---- toolbar: powers, tools, equipment ----
  // Tapping an equipment / ability / passive power chip shows its description in one shared line.
  const info = h('div', { class: 'equip-info', role: 'status', hidden: true });
  const showInfo = (key, text, extra = null) => () => {
    if (info.dataset.key === key && !info.hidden) { info.hidden = true; return; }
    info.dataset.key = key; info.replaceChildren(h('span', {}, text), extra ? extra() : null); info.hidden = false;
  };

  const powers = (run.powers || []).map(getPower).filter(Boolean);
  const canUse = (p) => ui.phase === 'ask' && enemy.hp > 0 && powerUsesLeft(p.id, run.powerUses) > 0 && (p.id === 'fixed_fate' || !!view.question);
  const firstUsable = powers.find(p => p.active && canUse(p));
  const spiritIcon = (p) => (spriteKeyForPower(p.id) ? spriteEl(spriteKeyForPower(p.id), { scale: 1, className: 'sp-power' }) : h('span', { 'aria-hidden': 'true' }, KIND_ICON.power));
  const usesText = (p) => (p.uses === null ? '' : `${powerUsesLeft(p.id, run.powerUses)}/${p.uses}`);
  const powerEls = powers.map(p => (p.active
    ? h('button', { class: 'btn btn-power', disabled: !canUse(p), title: p.desc, onclick: () => actions.usePower(p.id), 'aria-label': `권능 ${p.name} 사용, 남은 횟수 ${usesText(p)}` },
      spiritIcon(p), h('span', { class: 'pw-name' }, p.name), h('span', { class: 'count' }, usesText(p)), p === firstUsable ? h('kbd', {}, 'P') : null)
    : h('button', { class: `power-badge ${p.uses !== null && powerUsesLeft(p.id, run.powerUses) <= 0 ? 'is-spent' : ''}`, type: 'button', title: p.desc, onclick: showInfo(p.id, `✨ ${p.name} (자동) — ${p.desc}`) },
      spiritIcon(p), h('span', { class: 'pw-name' }, p.name), p.uses !== null ? h('span', { class: 'count' }, usesText(p)) : h('span', { class: 'pw-auto' }, '자동'))));

  const counts = new Map();
  for (const id of run.tools || []) counts.set(id, (counts.get(id) || 0) + 1);
  const tools = [];
  for (const [id, n] of counts) {
    const it = getItem(id);
    if (!it || it.kind !== 'tool') continue;
    tools.push(h('button', { class: 'btn btn-tool', disabled: busy, title: it.desc, onclick: () => actions.useTool(id) },
      KIND_ICON.tool, ' ', it.name, n > 1 ? h('span', { class: 'count' }, `×${n}`) : null));
  }
  const equipEls = SLOTS.map(s => {
    const it = equipId(run, s) ? getItem(equipId(run, s)) : null;
    // The weapon chip carries its potential: grade colour + pill; the info line lists the 3 lines.
    const pot = s === 'weapon' && it && weaponOf(run) ? weaponOf(run).potential : null;
    const text = it ? `${KIND_ICON[s]} ${it.name} — ${it.desc}` : `${SLOT_NAME[s]} 칸이 비어 있다. 보상이나 상인에게서 얻을 수 있다.`;
    return h('button', { class: `equip-chip ${it ? '' : 'is-empty'} ${it && it.rarity === 'rare' ? 'rare' : ''} ${pot ? `pot-chip g-${pot.grade}${isTripleResonance(pot) ? ' is-resonance' : ''}` : ''}`, type: 'button',
      title: pot ? `${text} · ${potentialText(pot)}` : undefined, onclick: showInfo(s, text, pot ? () => potentialBlock(pot, { compact: true }) : null) },
    h('span', { class: 'eq-icon', 'aria-hidden': 'true' }, KIND_ICON[s]), h('span', { class: 'eq-name' }, it ? it.name : `${SLOT_NAME[s]} 없음`),
    pot ? gradePill(pot, 'is-mini') : null);
  });
  const abilityEls = (run.abilities || []).map(getItem).filter(Boolean).map(it =>
    h('button', { class: `equip-chip ${it.rarity === 'rare' ? 'rare' : ''}`, type: 'button', onclick: showInfo(it.id, `${KIND_ICON.ability} ${it.name} — ${it.desc}`) },
      h('span', { class: 'eq-icon', 'aria-hidden': 'true' }, KIND_ICON.ability), h('span', { class: 'eq-name' }, it.name)));
  const showHint = ch.hintsPerFloor > 0 || player.hintsLeft > 0;
  const toolbar = h('footer', { class: 'toolbar' },
    powerEls.length ? h('div', { class: 'power-row', 'aria-label': '권능' }, powerEls) : null,
    h('div', { class: 'tool-row' },
      showHint ? h('button', { class: 'btn btn-tool btn-hint', disabled: busy || player.hintsLeft <= 0, onclick: actions.useHint, title: '오답 보기 1개 지우기 (층마다 충전)' },
        '💡 힌트 ', h('span', { class: 'count' }, String(player.hintsLeft)), ' ', h('kbd', {}, 'H')) : null,
      tools,
      !showHint && !tools.length ? h('span', { class: 'note' }, '도구 없음 — 적을 쓰러뜨려 보상을 얻으세요') : null),
    h('div', { class: 'equip-row', 'aria-label': '장비 · 이능력' }, equipEls, abilityEls),
    info);

  root.append(h('div', { class: `screen battle-screen ${fb ? 'in-feedback' : ''}` }, hud, arena, timer, card, choices, feedback, toolbar));

  actions.setKeys((e) => {
    if (ui.phase === 'ask') {
      const k = choiceKey(e);
      if (k !== undefined) { actions.answer(k); return true; }
      if (e.code === 'KeyH') { actions.useHint(); return true; }
      if (e.code === 'KeyP' && firstUsable) { actions.usePower(firstUsable.id); return true; }
    } else if ((ui.phase === 'feedback' || locked) && (e.key === 'Enter' || e.key === ' ')) {
      actions.advance(); return true;
    }
    return false;
  });
}
