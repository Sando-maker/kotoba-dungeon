import { CHARACTERS } from '../characters.js';
import { spriteEl, heroSpriteKey } from '../sprites/index.js';
import { h, ZONES, zoneLabel, CHAR_EMOJI } from '../uikit.js';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../difficulty.js';

// Title line-up: the five heroines (전사 in the middle), overlapping slightly so they fit at 375px.
export const TITLE_PARTY = ['archer', 'mage', 'adventurer', 'rogue', 'pirate'];

export function render(root, state, actions) {
  const { meta, run } = state;
  const notes = Object.keys(meta.wrongNotes).length;
  const deepest = Math.max(...meta.unlockedZones);

  const menu = h('nav', { class: 'menu', 'aria-label': '메인 메뉴' });
  if (run) {
    menu.append(h('button', { class: 'btn btn-primary btn-big', onclick: actions.continueRun },
      h('span', { class: 'btn-main' }, '이어하기'),
      h('span', { class: 'btn-sub' }, `${CHAR_EMOJI[run.character]} ${CHARACTERS[run.character].name} · ${zoneLabel(run.zone)} · ${run.status === 'merchant' ? '🧳 상인' : `${run.floor}층`} · Lv ${run.level}`)));
  }
  if (state.confirmNew) {
    menu.append(h('div', { class: 'confirm', role: 'alert' },
      h('p', {}, '진행 중인 탐험을 포기하고 새로 시작할까요? 지금까지 얻은 경험치는 영구 포인트로 남습니다.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-danger', onclick: actions.newGame }, '포기하고 새 게임'),
        h('button', { class: 'btn', onclick: actions.cancelNew }, '취소'))));
  } else {
    menu.append(h('button', { class: `btn ${run ? '' : 'btn-primary'} btn-big`, onclick: actions.newGame },
      h('span', { class: 'btn-main' }, '새 게임'),
      h('span', { class: 'btn-sub' }, meta.placementDone ? '캐릭터와 시작 구역 고르기' : '먼저 실력 진단부터 (약 3분)')));
  }
  menu.append(
    h('div', { class: 'row row-2' },
      h('button', { class: 'btn', onclick: () => actions.go('meta_shop') }, '🔮 영구 강화'),
      h('button', { class: 'btn', onclick: () => actions.go('credits') }, '📜 크레딧')));

  root.append(h('div', { class: 'screen title-screen' },
    h('header', { class: 'title-hero' },
      h('div', { class: 'torches', 'aria-hidden': 'true' }, h('span', { class: 'torch' }, '🔥'), h('span', { class: 'gate' }, '⛩️'), h('span', { class: 'torch t2' }, '🔥')),
      h('h1', { class: 'logo', lang: 'ja' }, 'コトバ', h('span', { class: 'logo-dot' }, '・'), 'ダンジョン'),
      h('p', { class: 'subtitle' }, '말의 던전'),
      h('div', { class: 'title-party', 'aria-hidden': 'true' },
        TITLE_PARTY.map(k => spriteEl(heroSpriteKey(k, (meta.lastGender || {})[k]), { scale: 2, className: 'sp-title' }))),
      h('p', { class: 'tagline' }, '일본어 문제를 맞혀 적을 쓰러뜨리고, 가나에서 한자검정 1급까지 내려가세요.')),
    menu,
    h('dl', { class: 'stats-strip' },
      h('div', {}, h('dt', {}, '영구 포인트'), h('dd', {}, String(meta.points))),
      h('div', {}, h('dt', {}, '가장 깊은 구역'), h('dd', {}, ZONES[deepest].short)),
      h('div', {}, h('dt', {}, '오답노트'), h('dd', {}, `${notes}문제`))),
    // Best record per difficulty: deepest zone/floor reached (👑 정복 for a full clear), — when never played.
    h('ul', { class: 'best-diff', 'aria-label': '난이도별 최고 기록' }, DIFFICULTY_ORDER.map((id) => {
      const d = DIFFICULTIES[id];
      const b = (meta.best || {})[id];
      return h('li', { class: `diff-${id}` }, h('span', { class: 'best-name' }, h('span', { 'aria-hidden': 'true' }, d.icon), ` ${d.name}`),
        h('span', { class: 'best-val' }, !b ? '—' : (b.cleared ? '👑 정복' : `구역 ${b.zone} · ${b.floor}층`)));
    })),
    h('p', { class: 'keys-hint' }, h('kbd', {}, '1'), '–', h('kbd', {}, '4'), ' 답 고르기 · ', h('kbd', {}, 'H'), ' 힌트 · ', h('kbd', {}, 'Enter'), ' 계속')));

  actions.setKeys((e) => {
    if (e.key === 'Enter' && run && !state.confirmNew) { actions.continueRun(); return true; }
    return false;
  });
}
