import { CHARACTERS } from '../characters.js';
import { runHeroEl } from './hero.js';
import { evolutionStage, formName, isEvolving } from '../evolution.js';
import { h, ja, ZONES, zoneLabel, TYPE_LABELS } from '../uikit.js';
import { difficultyOf } from '../difficulty.js';
import { runPoints } from '../meta.js';

function solved(item) {
  if (item.type === 'yoji') return ja(String(item.prompt).replace('○', item.answer), 'wr-q');
  return h('span', { class: 'wr-pair' }, ja(item.prompt, 'wr-q'), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), ja(item.answer, 'wr-a'));
}

export function render(root, state, actions) {
  const { run, wrong = [], newZones = [] } = state.res;
  const cleared = run.status === 'cleared';
  const ch = CHARACTERS[run.character];
  const diff = difficultyOf(run.difficulty);

  const list = wrong.length
    ? h('ol', { class: 'wrong-list' }, wrong.map(it => h('li', {},
      h('div', { class: 'wr-main' }, solved(it), h('span', { class: `chip chip-type t-${it.type}` }, TYPE_LABELS[it.type])),
      h('div', { class: 'gloss', lang: 'en' }, it.gloss))))
    : h('p', { class: 'note' }, run.wrongThisRun.length ? '틀린 문제 데이터를 불러오지 못했습니다.' : '이번 판에는 틀린 문제가 없습니다. 대단해요!');

  root.append(h('div', { class: `screen result-screen ${cleared ? 'is-clear' : 'is-dead'}` },
    h('header', { class: 'result-head' },
      h('div', { class: 'result-hero', 'aria-hidden': 'true' },
        runHeroEl(run, { scale: 3, frame: cleared ? 'attack' : 'idle', className: `sp-result ${cleared ? 'is-win' : 'is-down'}` })),
      h('div', { class: 'result-icon', 'aria-hidden': 'true' }, cleared ? '🏆' : '🪦'),
      h('h2', {}, cleared ? '던전 정복!' : '쓰러졌다…'),
      h('p', { class: `result-diff diff-${diff.id}` }, h('span', { 'aria-hidden': 'true' }, diff.icon), ` 난이도 ${diff.name} · 포인트 ×${diff.pointsMul}`),
      h('p', { class: 'note' }, isEvolving(run.character) ? `${ch.name} (${formName(run.character, evolutionStage(run.character, run.level))})` : ch.name, ` · 시작 ${zoneLabel(run.startZone)}`, Number.isFinite(run.gold) ? ` · 💰 남은 골드 ${run.gold}` : '')),
    h('dl', { class: 'stats-strip stats-4' },
      h('div', {}, h('dt', {}, '도달'), h('dd', {}, `구역 ${run.zone} · ${run.floor}층`, h('small', {}, ZONES[run.zone].short))),
      h('div', {}, h('dt', {}, '레벨'), h('dd', {}, `Lv ${run.level}`)),
      h('div', {}, h('dt', {}, '얻은 경험치'), h('dd', {}, `+${run.expGained}`)),
      h('div', {}, h('dt', {}, '영구 포인트'), h('dd', {}, `${state.meta.points} P`, h('small', {}, `이번 판 +${runPoints(run)}`)))),
    newZones.length ? h('p', { class: 'unlock-news' }, `🔓 새 구역 해금: ${newZones.map(z => zoneLabel(z)).join(', ')}`) : null,
    h('section', { class: 'panel' },
      h('h3', { class: 'sec-title' }, `이번 판에 틀린 문제 (${run.wrongThisRun.length})`),
      h('p', { class: 'note' }, '틀린 문제는 오답노트에 올라가 다음 판에서 더 자주 나옵니다.'),
      list),
    h('div', { class: 'row row-2 sticky-cta' },
      h('button', { class: 'btn btn-primary btn-big', onclick: actions.playAgain }, '다시 도전'),
      h('button', { class: 'btn btn-big', onclick: actions.toTitle }, '타이틀로'))));

  // Ignore keys briefly after mounting so a quick second Enter (from the last question) can't skip this list.
  const readyAt = performance.now() + 400;
  actions.setKeys((e) => {
    if (performance.now() < readyAt) return e.key === 'Enter' || e.key === ' ';
    if (e.key === 'Enter') { actions.playAgain(); return true; }
    return false;
  });
}
