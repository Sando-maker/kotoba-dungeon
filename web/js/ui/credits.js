import { h } from '../uikit.js';

const LICENCE = 'https://www.edrdg.org/edrdg/licence.html';
const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';
const SNAPSHOT = '2026-11-26'; // download date of the raw/ source files
const REPO = 'https://github.com/stephenmk/yomitan-jlpt-vocab';
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

export function render(root, state, actions) {
  root.append(h('div', { class: 'screen credits-screen' },
    h('header', { class: 'screen-head' },
      h('button', { class: 'btn btn-ghost btn-back', onclick: () => actions.go('title') }, '← 뒤로'),
      h('h2', {}, '크레딧')),
    h('section', { class: 'panel' },
      h('h3', { class: 'sec-title' }, '데이터 출처와 라이선스'),
      h('ul', { class: 'credit-list' },
        h('li', {}, '한자 데이터: KANJIDIC2 — © Electronic Dictionary Research and Development Group (EDRDG), CC BY-SA 4.0'),
        h('li', {}, '단어 데이터: JMdict — © EDRDG, CC BY-SA 4.0'),
        h('li', {}, 'JLPT 단어 목록: Jonathan Waller의 JLPT Resources(CC BY) 기반, stephenmk/yomitan-jlpt-vocab (CC BY-SA 4.0)')),
      h('p', {}, `원본 데이터 기준일: ${SNAPSHOT}`),
      h('p', {}, '사전 데이터를 가공·변형하여 문제로 만들었습니다 (읽기·표기 추출, 오답 보기 생성, 급수별 분류). 이렇게 만든 문제 데이터(data/*.json)는 CC BY-SA 4.0으로 배포합니다 — 자세한 내용은 ', link('data/LICENSE.txt', 'data/LICENSE.txt'), '.'),
      h('p', { class: 'links' }, '📄 ', link(LICENCE, 'EDRDG 라이선스 안내 (edrdg.org)'), h('br'), '📄 ', link(CC_BY_SA, 'CC BY-SA 4.0 (creativecommons.org)'), h('br'), '🐙 ', link(REPO, 'stephenmk/yomitan-jlpt-vocab (GitHub)'))),
    h('section', { class: 'panel' },
      h('h3', { class: 'sec-title' }, '알아 두기'),
      h('p', {}, 'JLPT 공식 단어 목록은 존재하지 않으며, 한자검정 범위는 JIS 수준 기준의 근사치입니다.'),
      h('p', { class: 'note' }, '문제와 정답은 모두 위 사전 데이터에서 자동으로 만들었습니다. 해설의 뜻은 사전의 영어 뜻(JMdict·KANJIDIC2)입니다.'),
      h('p', { class: 'note' }, '구역별 전투 배경은 pixelcore(xikhar/pixelcore, MIT)로 그렸습니다.'),
      h('p', { class: 'note' }, '플레이어 캐릭터(안드로이드 제외)는 Google 나노바나나로 그린 원안을 게임 팔레트의 도트로 변환해 썼습니다.')),
    h('button', { class: 'btn btn-full', onclick: () => actions.go('title') }, '타이틀로')));
  actions.setKeys((e) => { if (e.key === 'Escape' || e.key === 'Enter') { actions.go('title'); return true; } return false; });
}
