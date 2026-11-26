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
test('buildChoices: centroid heuristic does not find a mutation answer', () => {
  // Mutation pool: single edits of the answer, several sharing a position (a random
  // triple almost always leaves the answer as the unique centroid).
  const mut = { id: 'm', type: 'reading', answer: 'はかせ',
    distractors: ['はがせ', 'はかぜ', 'はっかせ', 'ばかせ', 'はかせい', 'ぱかせ', 'はあかせ', 'ほかせ'] };
  const wr = { id: 'w', type: 'writing', answer: '寒い', distractors: ['韓い', '漢い', '観い', '喚い', '官い', '干い', '簡い', '環い'] };
  for (const it of [mut, wr]) {
    let hit = 0;
    const N = 400;
    for (let s = 0; s < N; s++) {
      const { choices, answerIndex } = buildChoices(it, makeRng(s + 1));
      assertEq(new Set(choices).size, 4);
      hit += centroidHit(choices, answerIndex);
    }
    assert(hit / N <= 0.40, `${it.id}: centroid rate ${hit / N}`);
  }
});
test('buildChoices: okurigana tell avoided when possible', () => {
  const kun = { id: 'k', type: 'kanji_kun', answer: 'う（る）', distractors: ['か（う）', 'ひとつ', 'さかん', 'と（る）', 'こえ', 'み（る）', 'こわ', 'さむらい'] };
  for (let s = 0; s < 50; s++) {
    const { choices } = buildChoices(kun, makeRng(s));
    assert(choices.every(c => c.includes('（')), choices.join(','));
  }
});
test('buildChoices: zone 6 centroid guess rate <= 0.40 (reading+writing)', async () => {
  const z = await loadZone(6);
  const pool = z.items.filter(i => i.type === 'reading' || i.type === 'writing');
  const r = makeRng(606);
  const N = 300;
  let hit = 0;
  for (let n = 0; n < N; n++) {
    const it = pool[r.int(pool.length)];
    const { choices, answerIndex } = buildChoices(it, r);
    hit += centroidHit(choices, answerIndex);
  }
  assert(hit / N <= 0.40, 'zone 6 centroid rate ' + (hit / N).toFixed(3));
});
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
      assert(r >= 0.15 && r <= 0.25, `z${z} f${f} atk ratio ${r}`);
    }
  }
});
