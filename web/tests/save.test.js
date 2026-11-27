import { test, assert, assertEq } from './harness.js';
import { defaultMeta } from '../js/meta.js';
import { setQuestion } from '../js/combat.js';
import { newRun, startFloor } from '../js/run.js';
import { saveMeta, loadMeta, saveRun, loadRun, clearRun, setSaveFailHandler } from '../js/save.js';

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

// ---- fix round 1: semantic validation ----
test('loadRun rejects unknown character, out-of-range zone/floor, bad question', () => sandbox(() => {
  const good = startFloor(newRun('adventurer', 1, defaultMeta(), 5));
  const withQ = { ...good, battle: setQuestion(good.battle, 'q1', { choices: ['a', 'b', 'c', 'd'], answerIndex: 1 }) };
  const bads = [
    { character: 'wizard' }, { character: 'toString' }, { zone: 8 }, { zone: -1 }, { zone: 1.5 },
    { floor: 0 }, { floor: 6 }, { floor: 2.5 },
    { battle: { ...withQ.battle, question: { itemId: 'q1', choices: ['a', 'b'], answerIndex: 0 } } },
    { battle: { ...withQ.battle, question: { itemId: 'q1', choices: ['a', 'b', 'c', 'd'], answerIndex: 4 } } },
    { battle: { ...withQ.battle, question: { itemId: 'q1', choices: 'abcd', answerIndex: 0 } } },
    { battle: { ...withQ.battle, question: { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 } } },
  ];
  for (const b of bads) {
    localStorage.setItem(KR, JSON.stringify({ ...withQ, ...b }));
    assertEq(loadRun(), null, JSON.stringify(b).slice(0, 80));
  }
  saveRun(withQ); assertEq(loadRun(), withQ);
  const removed = { ...withQ, battle: { ...withQ.battle, question: { ...withQ.battle.question, choices: [null, 'b', null, 'd'] } } };
  saveRun(removed); assertEq(loadRun(), removed, 'null (removed) choices are fine');
}));
test('loadMeta drops out-of-range zones and always unlocks 0', () => sandbox(() => {
  localStorage.setItem(KM, JSON.stringify({ ...defaultMeta(), unlockedZones: [3, 9, -1, 2.5, 5], clearedZones: [0, 8, 2] }));
  const m = loadMeta();
  assertEq(m.unlockedZones, [0, 3, 5]); assertEq(m.clearedZones, [0, 2]);
}));
test('failed save write reports to the handler (and never throws)', () => sandbox(() => {
  const calls = [];
  const orig = Storage.prototype.setItem;
  setSaveFailHandler((e) => calls.push(e));
  try {
    Storage.prototype.setItem = function () { throw new Error('QuotaExceededError'); };
    saveMeta(defaultMeta());
    saveRun(newRun('robot', 0, defaultMeta(), 1));
  } finally {
    Storage.prototype.setItem = orig;
  }
  assertEq(calls.length, 2);
  saveMeta(defaultMeta());
  assertEq(calls.length, 2, 'successful write does not report');
  setSaveFailHandler(() => { throw new Error('handler bug'); });
  try {
    Storage.prototype.setItem = function () { throw new Error('x'); };
    saveMeta(defaultMeta()); // must not throw
  } finally {
    Storage.prototype.setItem = orig;
    setSaveFailHandler(null);
  }
}));

// ---- Task 1: equipment shape + legacy migration ----
test('loadRun migrates a legacy items run', () => sandbox(() => {
  const good = startFloor(newRun('adventurer', 1, defaultMeta(), 5));
  const legacy = { ...good, items: ['iron_sword', 'reading_blade', 'potion', 'hourglass', 'eraser', 'kana_hammer', 'half_strike'] };
  for (const k of ['equip', 'abilities', 'tools', 'powers', 'powerUses']) delete legacy[k];
  localStorage.setItem(KR, JSON.stringify(legacy));
  const l = loadRun();
  assert(l, 'loaded');
  assert(!('items' in l));
  assertEq(l.equip.weapon, { id: 'iron_sword', potential: null }); assertEq(l.tools, ['potion', 'eraser']); assertEq(l.abilities, ['hourglass', 'half_strike']);
  assert(l.gold > 0, 'sold extra weapons');
  saveRun(l); assertEq(loadRun(), l, 'round trip');
}));
test('loadRun rejects wrong-typed equipment fields', () => sandbox(() => {
  const good = startFloor(newRun('adventurer', 1, defaultMeta(), 5));
  for (const b of [{ tools: 'x' }, { abilities: {} }, { powers: 3 }, { equip: 5 }, { equip: [] }, { gold: 'x' }, { gold: NaN }, { powerUses: [] }, { tools: [1] }]) {
    localStorage.setItem(KR, JSON.stringify({ ...good, ...b }));
    assertEq(loadRun(), null, JSON.stringify(b));
  }
}));
