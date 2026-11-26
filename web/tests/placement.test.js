import { test, assertEq } from './harness.js';
import { placementPlan, placementResult } from '../js/placement.js';

const answersFor = (passing) => placementPlan().map((zone, i) => ({ zone, correct: passing(zone, i) }));

test('placement plan', () => {
  const p = placementPlan();
  assertEq(p.length, 21); assertEq(p.slice(0, 4), [0, 0, 0, 1]); assertEq(p[20], 6);
});
test('all correct -> 6', () => assertEq(placementResult(answersFor(() => true)), 6));
test('fail at zone 3 -> 2', () => assertEq(placementResult(answersFor((z) => z < 3)), 2));
test('fail at zone 0 -> 0', () => assertEq(placementResult(answersFor(() => false)), 0));
test('2 of 3 passes', () => assertEq(placementResult(answersFor((z, i) => z < 2 || i % 3 !== 0)), 6));
test('never 7', () => assertEq(placementResult([...answersFor(() => true), { zone: 7, correct: true }, { zone: 7, correct: true }, { zone: 7, correct: true }]), 6));
