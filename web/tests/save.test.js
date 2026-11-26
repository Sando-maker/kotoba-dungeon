import { test, assert, assertEq } from './harness.js';
import { defaultMeta } from '../js/meta.js';
import { setQuestion } from '../js/combat.js';
import { newRun, startFloor } from '../js/run.js';
import { saveMeta, loadMeta, saveRun, loadRun, clearRun } from '../js/save.js';

const KM = 'jrl.meta.v1', KR = 'jrl.run.v1';
// Back up and restore the real keys around each test.
function sandbox(fn) {
  const bm = localStorage.getItem(KM), br = localStorage.getItem(KR);
  try { return fn(); } finally {
    for (const [k, v] of [[KM, bm], [KR, br]]) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
  }
}

test('meta save/load roundtrip', () => sandbox(() => {
  const m = { ...defaultMeta(), totalExp: 9, points: 4, unlockedZones: [0, 1] };
  saveMeta(m); assertEq(loadMeta(), m);
}));
test('load corrupt save', () => sandbox(() => {
  localStorage.setItem(KM, '{oops'); localStorage.setItem(KR, '{oops');
  assertEq(loadMeta(), defaultMeta()); assertEq(loadRun(), null);
}));
test('missing save', () => sandbox(() => {
  localStorage.removeItem(KM); localStorage.removeItem(KR);
  assertEq(loadMeta(), defaultMeta()); assertEq(loadRun(), null);
}));
test('version mismatch resets', () => sandbox(() => {
  localStorage.setItem(KM, JSON.stringify({ ...defaultMeta(), version: 2, totalExp: 99 }));
  assertEq(loadMeta(), defaultMeta());
}));
test('missing meta fields filled', () => sandbox(() => {
  localStorage.setItem(KM, JSON.stringify({ version: 1, totalExp: 5 }));
  assertEq(loadMeta(), { ...defaultMeta(), totalExp: 5 });
}));
test('run missing fields -> null', () => sandbox(() => {
  localStorage.setItem(KR, JSON.stringify({ character: 'robot', zone: 0 }));
  assertEq(loadRun(), null);
}));
test('resume mid-battle', () => sandbox(() => {
  let r = startFloor(newRun('adventurer', 2, defaultMeta(), 5));
  r = { ...r, battle: setQuestion(r.battle, 'q42', { choices: ['a', 'b', 'c', 'd'], answerIndex: 2 }) };
  saveRun(r);
  const l = loadRun();
  assertEq(l.player.hp, r.player.hp); assertEq(l.battle.enemy.hp, r.battle.enemy.hp);
  assertEq(l.battle.question.itemId, 'q42'); assertEq(l, r);
  clearRun(); assertEq(loadRun(), null);
}));

// ---- Task 8: type validation ----
test('loadRun rejects wrong-typed arrays and numbers', () => sandbox(() => {
  const good = startFloor(newRun('adventurer', 1, defaultMeta(), 5));
  const bads = [
    { items: 'potion' }, { wrongThisRun: null }, { zonesClearedThisRun: {} },
    { zone: '1' }, { floor: NaN }, { level: null }, { rngState: 'x' }, { zone: Infinity },
  ];
  for (const b of bads) {
    localStorage.setItem(KR, JSON.stringify({ ...good, ...b }));
    assertEq(loadRun(), null, JSON.stringify(b));
  }
  const noRng = { ...good }; delete noRng.rngState;
  localStorage.setItem(KR, JSON.stringify(noRng)); assertEq(loadRun(), null, 'missing rngState');
  saveRun(good); assertEq(loadRun(), good);
}));
test('loadMeta coerces wrong-typed fields to defaults', () => sandbox(() => {
  const d = defaultMeta();
  localStorage.setItem(KM, JSON.stringify({ version: 1, totalExp: 'lots', points: 7, unlockedZones: 3, clearedZones: [1], unlocks: {}, wrongNotes: [], placementDone: 'yes' }));
  assertEq(loadMeta(), { ...d, points: 7, clearedZones: [1] });
  localStorage.setItem(KM, JSON.stringify({ version: 1, wrongNotes: null, unlockedZones: [] }));
  assertEq(loadMeta(), d, 'null object and empty zones -> default');
}));
