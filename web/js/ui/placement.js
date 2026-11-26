import { h, ZONES, zoneLabel, questionHead, promptView, choiceGrid, choiceKey } from '../uikit.js';

export function render(root, state, actions) {
  const pl = state.pl;

  if (pl.phase === 'done') {
    const z = pl.result;
    const right = pl.answers.filter(a => a.correct).length;
    root.append(h('div', { class: 'screen placement-screen' },
      h('header', { class: 'result-head' },
        h('div', { class: 'result-icon', 'aria-hidden': 'true' }, '🗝️'),
        h('h2', {}, `구역 ${z}까지 열렸습니다`),
        h('p', { class: 'note' }, `${pl.answers.length}문제 중 ${right}문제 정답 · 추천 시작: ${zoneLabel(z)}`)),
      h('div', { class: 'zone-ladder' }, ZONES.map((zn, i) =>
        h('div', { class: `rung ${i <= z ? 'open' : ''} ${i === z ? 'here' : ''}` }, h('span', {}, i <= z ? '🔓' : '🔒'), ` ${i} · ${zn.short}`))),
      h('p', { class: 'note' }, '더 깊은 구역은 앞 구역의 보스를 쓰러뜨리면 열립니다. 구역 7은 구역 6을 클리어해야 열립니다.'),
      h('button', { class: 'btn btn-primary btn-big btn-full', onclick: actions.plDone }, '캐릭터 고르러 가기')));
    actions.setKeys((e) => { if (e.key === 'Enter') { actions.plDone(); return true; } return false; });
    return;
  }

  const { item, choices, answerIndex, zone } = pl.q;
  const reveal = pl.phase === 'feedback';
  const total = pl.plan.length;
  const shown = reveal ? pl.answers.length : pl.answers.length + 1;
  root.append(h('div', { class: 'screen placement-screen' },
    h('header', { class: 'screen-head' },
      h('h2', {}, '실력 진단'),
      h('span', { class: 'pl-count' }, `${shown} / ${total}`)),
    h('div', { class: 'pl-progress', 'aria-hidden': 'true' }, h('span', { style: { width: `${(shown / total) * 100}%` } })),
    h('p', { class: 'note' }, `구역마다 3문제, 2문제 이상 맞히면 통과. 시간 제한 없음. 지금: ${zoneLabel(zone)}`),
    h('section', { class: `qcard ${reveal ? (pl.chosen === answerIndex ? 'was-right' : 'was-wrong') : ''}` },
      questionHead(item), promptView(item)),
    choiceGrid(choices, { answerIndex, chosen: pl.chosen, reveal, onPick: actions.plAnswer }),
    h('div', { class: 'row row-2' },
      h('button', { class: 'btn', disabled: reveal, onclick: () => actions.plAnswer(null) }, '🤔 모르겠어요'),
      h('button', { class: 'btn btn-ghost', onclick: actions.plSkip }, '건너뛰기 (가나부터 시작)'))));

  actions.setKeys((e) => {
    if (pl.phase === 'ask') {
      const k = choiceKey(e);
      if (k !== undefined) { actions.plAnswer(k); return true; }
    } else if (e.key === 'Enter' || e.key === ' ') { actions.plContinue(); return true; }
    return false;
  });
}
