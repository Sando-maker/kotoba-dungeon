// Shared UI helpers and labels (no game logic).

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

// Japanese text node; okurigana in （…） is dimmed, e.g. う（る）.
export function ja(text, cls = '') {
  const s = String(text ?? '');
  const parts = s.split(/(（[^）]*）)/).filter(Boolean);
  return h('span', { class: `ja ${cls}`.trim(), lang: 'ja' },
    parts.map(p => (p.startsWith('（') ? h('span', { class: 'okuri' }, p) : p)));
}

export const ZONES = [
  { short: '가나', long: '히라가나·가타카나' },
  { short: 'N5', long: 'JLPT N5' },
  { short: 'N4', long: 'JLPT N4' },
  { short: 'N3', long: 'JLPT N3' },
  { short: 'N2', long: 'JLPT N2' },
  { short: 'N1', long: 'JLPT N1' },
  { short: '한자검정 준1급', long: '한자검정 준1급', approx: true },
  { short: '한자검정 1급', long: '한자검정 1급', approx: true },
];
export const zoneLabel = (z) => `구역 ${z} · ${ZONES[z] ? ZONES[z].short : '?'}`;

export const TYPE_LABELS = {
  kana: '가나', reading: '읽기', writing: '쓰기(한자 고르기)',
  kanji_on: '음독', kanji_kun: '훈독', yoji: '사자성어', okurigana: '오쿠리가나',
};

export function typeInstruction(item) {
  if (!item) return '';
  if (item.type === 'kana') {
    const sub = String(item.id).split(':')[1];
    if (sub === 'k2r') return '이 가나의 발음(로마자)은?';
    // r2k/h2k/k2h ids are kana:<sub>:<script?>:<text>; multi-kana strings share them.
    if (sub === 'r2k') return String(item.id).split(':')[2] === 'k' ? '이 발음의 가타카나는?' : '이 발음의 히라가나는?';
    if (sub === 'h2k') return '같은 소리의 가타카나는?';
    if (sub === 'k2h') return '같은 소리의 히라가나는?';
    return '알맞은 가나를 고르세요';
  }
  return {
    reading: '이 단어의 읽는 법은?',
    writing: '이 읽기에 맞는 한자 표기는?',
    kanji_on: '이 한자의 음독(音読み)은?',
    kanji_kun: '이 한자의 훈독(訓読み)은?',
    yoji: '○에 들어갈 한자는?',
    okurigana: '이 읽기에 맞는 표기(오쿠리가나)는?',
  }[item.type] || '';
}

// Two-tap confirmation (equipment replacement): 'ask' on the first tap (or a different item), 'wait' when the
// second tap comes within CONFIRM_GAP_MS (a double-tap must not skip the question), else 'go'.
export const CONFIRM_GAP_MS = 300;
export function confirmStep(pick, screen, id, now) {
  if (!pick || pick.screen !== screen || pick.id !== id) return 'ask';
  return now - (Number(pick.at) || 0) < CONFIRM_GAP_MS ? 'wait' : 'go';
}

export const CHAR_EMOJI = { adventurer: '⚔️', archer: '🏹', mage: '🔮', rogue: '🗡️', pirate: '⚓', skeleton: '💀', robot: '🤖', slime_hero: '🟢' };
export const KIND_ICON = { weapon: '🗡️', armor: '🛡️', accessory: '💍', tool: '🧪', ability: '✨', power: '🌟' };
export const KIND_NAME = { weapon: '무기', armor: '방어구', accessory: '장신구', tool: '도구', ability: '이능력', power: '권능' };

// Is a string mostly latin (romaji)? Used to pick fonts/lang.
export const isLatin = (s) => /^[\x20-\x7e]+$/.test(String(s ?? ''));
// Display length: full-width chars count 1, ascii 0.55.
export function dispLen(s) {
  let n = 0;
  for (const ch of String(s ?? '')) n += ch.charCodeAt(0) < 0x7f ? 0.55 : 1;
  return Math.max(1, n);
}

export function bar(cur, max, cls) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
  return h('div', { class: `bar ${cls}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': cur },
    h('div', { class: 'bar-fill', style: { width: `${pct}%` } }),
    h('span', { class: 'bar-text' }, `${Math.max(0, cur)} / ${max}`));
}

// ---- question widgets (shared by battle + placement) ----
export function questionHead(item, extra = []) {
  return h('div', { class: 'qhead' },
    h('span', { class: `chip chip-type t-${item.type}` }, TYPE_LABELS[item.type] || item.type),
    extra,
    h('span', { class: 'qinstr' }, typeInstruction(item)));
}

export function promptView(item) {
  const latin = isLatin(item.prompt);
  const len = dispLen(item.prompt);
  const max = item.type === 'yoji' ? 76 : (len <= 2 ? 72 : len <= 4 ? 64 : 56);
  const body = item.type === 'yoji'
    ? h('span', { class: 'ja', lang: 'ja' }, String(item.prompt).split(/(○)/).filter(Boolean).map(p => (p === '○' ? h('span', { class: 'blank' }, '○') : p)))
    : (latin ? h('span', { lang: 'en' }, item.prompt) : ja(item.prompt));
  const sub = (item.type === 'writing' || item.type === 'okurigana') && item.hint
    ? h('p', { class: 'qsub' }, h('span', { class: 'qsub-label' }, '뜻(영어)'), ' ', h('span', { lang: 'en' }, item.hint))
    : null;
  return h('div', { class: 'prompt-wrap' },
    h('div', { class: `prompt ${latin ? 'latin' : ''} ${item.type === 'yoji' ? 'prompt-yoji' : ''}`, style: { '--len': String(len), '--max': `${max}px` } }, body),
    sub);
}

// opts: {answerIndex, chosen, reveal, onPick, disabled}
export function choiceGrid(choices, opts) {
  const { answerIndex, chosen, reveal, onPick } = opts;
  return h('div', { class: 'choices', role: 'group', 'aria-label': '보기' }, choices.map((c, i) => {
    if (c === null) {
      return h('button', { class: 'choice is-removed', disabled: true, 'aria-label': `${i + 1}번 보기 지워짐` },
        h('kbd', {}, String(i + 1)), h('span', { class: 'choice-text' }, '— 지워짐 —'));
    }
    let cls = 'choice';
    if (reveal) {
      if (i === answerIndex) cls += ' is-correct';
      else if (i === chosen) cls += ' is-wrong';
      else cls += ' is-dim';
    }
    const len = dispLen(c);
    const size = len <= 4 ? 'c-l' : len <= 8 ? 'c-m' : 'c-s';
    return h('button', { class: `${cls} ${size}`, disabled: !!reveal || opts.disabled, onclick: () => onPick(i) },
      h('kbd', {}, String(i + 1)),
      isLatin(c) ? h('span', { class: 'choice-text', lang: 'en' }, c) : ja(c, 'choice-text'),
      reveal && i === answerIndex ? h('span', { class: 'mark', 'aria-label': '정답' }, '✓') : null,
      reveal && i === chosen && i !== answerIndex ? h('span', { class: 'mark', 'aria-label': '내 답' }, '✗') : null);
  }));
}

export const choiceKey = (e) => ({ Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code]);
