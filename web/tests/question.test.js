import { test, assert, assertEq } from './harness.js';
import { makeRng, rngFromState } from '../js/rng.js';
import { B } from '../js/balance.js';
import { pickItem, buildChoices, loadZone, totalDistances } from '../js/question.js';

const item = { id: 'a', answer: 'A', distractors: ['b', 'c', 'd', 'e', 'f'] };

test('rng restore', () => {
  const r = makeRng(42);
  r.next(); r.next();
  const r2 = rngFromState(r.state());
  for (let i = 0; i < 20; i++) assertEq(r.next(), r2.next());
});
test('rng basics', () => {
  const r = makeRng(1);
  for (let i = 0; i < 200; i++) { const n = r.int(5); assert(n >= 0 && n < 5 && Number.isInteger(n)); }
  const arr = [1, 2, 3, 4, 5];
  const s = r.shuffle(arr);
  assertEq(arr, [1, 2, 3, 4, 5]);
  assertEq([...s].sort(), [1, 2, 3, 4, 5]);
  assertEq(r.pick([]), undefined);
  assertEq(makeRng(7).next(), makeRng(7).next());
});
test('buildChoices unique', () => {
  const r = makeRng(3);
  for (let i = 0; i < 100; i++) {
    const { choices, answerIndex } = buildChoices(item, r);
    assertEq(choices.length, 4);
    assertEq(new Set(choices).size, 4);
    assertEq(choices.filter(c => c === 'A').length, 1);
    assertEq(choices[answerIndex], 'A');
    choices.forEach(c => assert(c === 'A' || item.distractors.includes(c)));
  }
});
test('buildChoices removeCount', () => {
  const r = makeRng(5);
  for (const k of [0, 1, 2]) {
    const { choices, answerIndex } = buildChoices(item, r, k);
    assertEq(choices.filter(c => c === null).length, k);
    assert(choices[answerIndex] === 'A');
  }
});
test('buildChoices dedupes duplicates', () => {
  const dup = { id: 'd', answer: 'A', distractors: ['b', 'b', 'A', 'c', 'd'] };
  const { choices } = buildChoices(dup, makeRng(9));
  assertEq(new Set(choices).size, 4);
});
test('pickItem draws a noted item with fixed chance', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: 'i' + i }));
  const r = makeRng(11);
  let hit = 0;
  for (let i = 0; i < 1000; i++) if (pickItem({ items }, r, { i0: 1 }).id === 'i0') hit++;
  // B.wrongNoteChance = 0.25 (vs 10% uniform)
  assert(hit > 190 && hit < 320, 'hit=' + hit);
});
test('pickItem wrong-note share holds in a 4000-item zone', () => {
  assertEq(B.wrongNoteChance, 0.25);
  const items = Array.from({ length: 4000 }, (_, i) => ({ id: 'i' + i }));
  const notes = {};
  for (let i = 0; i < 10; i++) notes['i' + i * 397] = 1 + (i % 2);
  notes.i5 = 0; // cleared notes don't count
  const r = makeRng(21);
  const N = 2000;
  let noted = 0, cleared = 0;
  for (let i = 0; i < N; i++) {
    const id = pickItem({ items }, r, notes).id;
    if (notes[id] > 0) noted++;
    if (id === 'i5') cleared++;
  }
  assert(noted / N >= 0.18 && noted / N <= 0.32, 'noted share=' + noted / N);
  assert(cleared < 5, 'cleared=' + cleared);
});
test('pickItem: excluded notes are not drawn; all-noted zone still works', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const r = makeRng(4);
  for (let i = 0; i < 100; i++) assert(pickItem({ items }, r, { a: 1 }, new Set(['a'])).id !== 'a');
  for (let i = 0; i < 50; i++) assert(['a', 'b', 'c'].includes(pickItem({ items }, r, { a: 1, b: 1, c: 1 }).id));
});
test('pickItem excludeIds', () => {
  const items = [{ id: 'x' }, { id: 'y' }];
  const r = makeRng(2);
  for (let i = 0; i < 50; i++) assertEq(pickItem({ items }, r, {}, new Set(['x'])).id, 'y');
  assert(['x', 'y'].includes(pickItem({ items }, r, {}, new Set(['x', 'y'])).id));
});
test('loadZone over HTTP', async () => {
  const z = await loadZone(0);
  assert(z.items.length > 0);
  assert((await loadZone(0)) === z, 'cached');
});
test('loadZone shares the in-flight request', async () => {
  const a = loadZone(3), b = loadZone(3);
  assert(a === b, 'same promise');
  assert((await a) === (await b));
});

// The "centroid" guess: pick the choice with the smallest total edit distance to the
// others (ties split evenly). Returns the probability that this guess hits the answer.
function centroidHit(choices, answerIndex) {
  const T = totalDistances(choices);
  const m = Math.min(...T);
  const mins = T.map((t, i) => (t === m ? i : -1)).filter(i => i >= 0);
  return mins.includes(answerIndex) ? 1 / mins.length : 0;
}
// The "anti-centroid" guess: drop the unique centroid (if any), guess uniformly among
// the rest. Returns the probability that this guess hits the answer.
function antiHit(choices, answerIndex) {
  const T = totalDistances(choices);
  const m = Math.min(...T);
  const mins = T.map((t, i) => (t === m ? i : -1)).filter(i => i >= 0);
  if (mins.length !== 1) return 1 / choices.length;
  return mins[0] === answerIndex ? 0 : 1 / (choices.length - 1);
}
// The "plainest" guess: fewest kana + dakuten/handakuten (mutations mostly add voicing,
// っ or a long vowel, so a plain answer would stand out). Ties split evenly.
const VOICED = new Set(Array.from('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ'));
const marks = (s) => Array.from(s.replace(/[（）]/g, '')).reduce((n, ch) => n + 1 + (VOICED.has(ch) ? 1 : 0), 0);
function plainHit(choices, answerIndex) {
  const M = choices.map(marks);
  const m = Math.min(...M);
  const mins = M.map((t, i) => (t === m ? i : -1)).filter(i => i >= 0);
  return mins.includes(answerIndex) ? 1 / mins.length : 0;
}
function guessRates(items, rngFor, N) {
  let c = 0, a = 0, p = 0;
  for (let n = 0; n < N; n++) {
    const r = rngFor(n);
    const it = items[n % items.length];
    const { choices, answerIndex } = buildChoices(it, r);
    assertEq(new Set(choices).size, 4);
    assertEq(choices[answerIndex], it.answer);
    c += centroidHit(choices, answerIndex);
    a += antiHit(choices, answerIndex);
    p += plainHit(choices, answerIndex);
  }
  return { c: c / N, a: a / N, p: p / N };
}
// Mutation pool: single edits of the answer, several sharing a position.
const MUT = { id: 'm', type: 'reading', answer: 'はかせ',
  distractors: ['はがせ', 'はかぜ', 'はっかせ', 'ばかせ', 'はかせい', 'ぱかせ', 'はあかせ', 'ほかせ'] };
// Same-position kanji substitutions (a 4-way centroid tie is available).
const WR = { id: 'w', type: 'writing', answer: '寒い', distractors: ['韓い', '漢い', '観い', '喚い', '官い', '干い', '簡い', '環い'] };
// Builder output for ひけつ: single mutations at different positions plus a decoy
// family (びけつ and its mutations びけいつ/びけづ/びっけつ, two edits from the answer).
const DECOY = { id: 'h', type: 'reading', answer: 'ひけつ',
  distractors: ['びけつ', 'ひげつ', 'ひけいつ', 'ひけっつ', 'ひけづ', 'ひっけつ', 'びけいつ', 'びけづ', 'びっけつ'] };
// The same item without the decoy family: no triple can hide the answer.
const NO_DECOY = { id: 'h0', type: 'reading', answer: 'ひけつ',
  distractors: ['びけつ', 'ひげつ', 'ひけいつ', 'ひけっつ', 'ひけづ', 'ひっけつ'] };
// Mutations that add and remove marks (voicing, small ょ, long vowel) plus a decoy family.
const MIXED = { id: 'j', type: 'reading', answer: 'じょうほう',
  distractors: ['しょうほう', 'じょほう', 'じょうぼう', 'じょうほ', 'じょうぽう', 'じようほう', 'しょほう', 'しょうぽう', 'しょうぼう'] };
// Unrelated readings (kanji_on style): the answer is rarely the centroid by chance.
const ON = { id: 'o', type: 'kanji_on', answer: 'しょう',
  distractors: ['かん', 'せい', 'ちょう', 'とう', 'りょく', 'ばく', 'しん', 'こう'] };

test('buildChoices: centroid and anti-centroid guesses stay near chance (synthetic)', () => {
  for (const it of [MUT, WR, DECOY, MIXED, ON]) {
    const { c, a } = guessRates([it], (s) => makeRng(s + 1), 800);
    assert(c >= 0.18 && c <= 0.32, `${it.id}: centroid rate ${c}`);
    assert(a <= 0.36, `${it.id}: anti-centroid rate ${a}`);
  }
  // The decoy family must not make the plainest choice a give-away when marks can be balanced.
  const { p } = guessRates([MIXED], (s) => makeRng(s + 1), 800);
  assert(p <= 0.32, 'plainest-choice rate ' + p);
});
test('buildChoices: decoy family makes the difference', () => {
  // Without a decoy family the answer is always the centroid; with it, about 1 in 4.
  assertEq(guessRates([NO_DECOY], (s) => makeRng(s + 1), 200).c, 1);
  const { c } = guessRates([DECOY], (s) => makeRng(s + 1), 800);
  assert(c < 0.32, 'centroid ' + c);
});
test('buildChoices: deterministic for a given rng state', () => {
  for (const it of [MUT, WR, DECOY, MIXED, ON]) {
    for (let s = 0; s < 20; s++) assertEq(buildChoices(it, makeRng(s), 1), buildChoices(it, makeRng(s), 1));
  }
});
test('buildChoices: okurigana tell avoided when possible', () => {
  const kun = { id: 'k', type: 'kanji_kun', answer: 'う（る）', distractors: ['か（う）', 'ひとつ', 'さかん', 'と（る）', 'こえ', 'み（る）', 'こわ', 'さむらい'] };
  for (let s = 0; s < 50; s++) {
    const { choices } = buildChoices(kun, makeRng(s));
    assert(choices.every(c => c.includes('（')), choices.join(','));
  }
});
for (const zone of [6, 7]) {
  test(`buildChoices: zone ${zone} reading centroid <= 0.32, anti-centroid <= 0.38, plainest <= 0.36`, async () => {
    const z = await loadZone(zone);
    const items = z.items.filter(i => i.type === 'reading');
    const pick = makeRng(600 + zone);
    const sample = Array.from({ length: 400 }, () => items[pick.int(items.length)]);
    const { c, a, p } = guessRates(sample, (n) => makeRng(9000 + zone * 1000 + n), 400);
    assert(c <= 0.32, `zone ${zone} centroid rate ${c.toFixed(3)}`);
    assert(a <= 0.38, `zone ${zone} anti-centroid rate ${a.toFixed(3)}`);
    assert(p <= 0.36, `zone ${zone} plainest-choice rate ${p.toFixed(3)}`);
  });
}
test('balance enemy ranges per zone', () => {
  for (let z = 0; z <= 7; z++) {
    const lv = 1 + z * B.startLevelBonusPerZone;
    const atk = B.baseAtk + (lv - 1) * B.atkPerLevel;
    const hp = B.baseHp + (lv - 1) * B.hpPerLevel;
    for (let f = 1; f <= 4; f++) {
      const hits = B.enemyHp(z, f) / atk;
      assert(hits >= 3 && hits <= 5, `z${z} f${f} hits ${hits}`);
    }
    const boss = B.enemyHp(z, 5) / atk;
    assert(boss >= 7 && boss <= 9, `z${z} boss hits ${boss}`);
    for (let f = 1; f <= 5; f++) {
      const r = B.enemyAtk(z, f) / hp;
      assert(r >= 0.2 && r <= 0.28, `z${z} f${f} atk ratio ${r}`); // 22%..26% + rounding (final-fix rebalance)
    }
  }
});

// ---- x3 data: okurigana and the new kana / JLPT kanji items ----
import { soundsLike } from '../js/question.js';
import { TYPE_LABELS, typeInstruction } from '../js/uikit.js';

// builder output for すくない (zone 1)
const OKURI = { id: 'o:1', type: 'okurigana', prompt: 'すくない', answer: '少ない', hint: 'few',
  distractors: ['少くない', '少くな', '少くなり', '少くなしい', '少なみ', '少な', '少なに', '少なり', '少なひ', '少なち'] };
test('okurigana: soundsLike and label', () => {
  assert(soundsLike('美くしい', 'うつくしい'));
  assert(soundsLike('少くない', 'すくない'));
  assert(soundsLike('申うし込む', 'もうしこむ'));
  assert(!soundsLike('美じい', 'うつくしい'));
  assertEq(TYPE_LABELS.okurigana, '오쿠리가나');
  assert(typeInstruction(OKURI).length > 0);
});
test('buildChoices: okurigana usually shows a sound-alike wrong split, guesses near chance', () => {
  let alike = 0;
  for (let s = 0; s < 200; s++) {
    const { choices, answerIndex } = buildChoices(OKURI, makeRng(s));
    assertEq(choices[answerIndex], '少ない');
    assertEq(new Set(choices).size, 4);
    if (choices.some((c, i) => i !== answerIndex && soundsLike(c, OKURI.prompt))) alike++;
  }
  // only sound-alike triples when they can be mixed to <= 0.30 per guess (true here)
  assert(alike / 200 >= 0.9, 'sound-alike share ' + alike / 200);
  const { c, a, p } = guessRates([OKURI], (s) => makeRng(s + 1), 800);
  assert(c <= 0.32 && a <= 0.36 && p <= 0.32, `centroid ${c} anti ${a} plainest ${p}`);
});
const zoneRates = async (zone, filter, seed) => {
  const z = await loadZone(zone);
  const items = z.items.filter(filter);
  const pick = makeRng(seed);
  const sample = Array.from({ length: 300 }, () => items[pick.int(items.length)]);
  return guessRates(sample, (n) => makeRng(seed * 7 + n), 300);
};
for (const [zone, type] of [[1, 'okurigana'], [3, 'okurigana'], [5, 'okurigana'], [1, 'kanji_kun'], [1, 'kanji_on'], [3, 'kanji_kun']]) {
  test(`buildChoices: zone ${zone} ${type} centroid/plainest <= 0.32`, async () => {
    const { c, a, p } = await zoneRates(zone, (i) => i.type === type, 700 + zone);
    assert(c <= 0.32, `centroid ${c.toFixed(3)}`);
    assert(a <= 0.36, `anti-centroid ${a.toFixed(3)}`);
    assert(p <= 0.32, `plainest ${p.toFixed(3)}`);
  });
}
test('buildChoices: zone 0 multi-kana strings centroid/plainest <= 0.32', async () => {
  const multi = (i) => Array.from(i.prompt.replace(/[ゃゅょャュョ]/g, '')).length > 1 && !/^[a-zāīūēō']+$/.test(i.prompt)
    || /^[a-zāīūēō]+$/.test(i.prompt) && Array.from(i.answer.replace(/[ゃゅょャュョ]/g, '')).length > 1;
  const { c, a, p } = await zoneRates(0, multi, 900);
  assert(c <= 0.32, `centroid ${c.toFixed(3)}`);
  assert(a <= 0.36, `anti-centroid ${a.toFixed(3)}`);
  assert(p <= 0.32, `plainest ${p.toFixed(3)}`);
});
