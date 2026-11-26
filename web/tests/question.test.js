import { test, assert, assertEq } from './harness.js';
import { makeRng, rngFromState } from '../js/rng.js';
import { B } from '../js/balance.js';
import { pickItem, buildChoices, loadZone } from '../js/question.js';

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
test('pickItem weights wrong notes', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: 'i' + i }));
  const r = makeRng(11);
  let hit = 0;
  for (let i = 0; i < 1000; i++) if (pickItem({ items }, r, { i0: 1 }).id === 'i0') hit++;
  // expected ~ 3/12 = 25% vs 10% uniform
  assert(hit > 190 && hit < 320, 'hit=' + hit);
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
