import { test, assert, assertEq } from './harness.js';
import { makeRng, rngFromState } from '../js/rng.js';
import { getItem } from '../js/items.js';
import { CHARACTERS } from '../js/characters.js';
import { defaultMeta, buyUnlock } from '../js/meta.js';
import { answer, setQuestion, startBattle } from '../js/combat.js';
import {
  GRADES, GRADE_NAMES, LINE_TYPES, QTYPES, GRADE_UP_P, NEW_WEAPON_POTENTIAL_P, RESONANCE_MUL,
  rollPotential, rollNewWeaponPotential, isTripleResonance, potentialHooks, sanitizePotential,
  awakenCost, canAwaken, awaken, lineText,
} from '../js/potential.js';
import {
  newRun, startFloor, afterBattle, chooseReward, equipItem, addItem, migrateRun, ownedItems, hookItems,
  killGold, weaponId, weaponOf, equipId,
} from '../js/run.js';
import { buy } from '../js/shop.js';
import { saveRun, loadRun } from '../js/save.js';

const KR = 'jrl.run.v1';
const sandbox = (fn) => {
  const br = localStorage.getItem(KR);
  try { return fn(); } finally { if (br === null) localStorage.removeItem(KR); else localStorage.setItem(KR, br); }
};
const L = (type, grade, extra = {}) => ({ type, grade, value: LINE_TYPES[type].values[GRADES.indexOf(grade)], ...extra });
const pot = (grade, lines) => ({ grade, lines });
const toMerchant = (seed = 1, zone = 0, tweak = (r) => r) => {
  const r = tweak(newRun('adventurer', zone, defaultMeta(), seed));
  return chooseReward(afterBattle(startFloor({ ...r, floor: 3 }), true), null);
};

// ---- tables ----
test('potential tables: 4 grades, 8 line types, ascending positive values, Korean labels', () => {
  assertEq(GRADES, ['rare', 'epic', 'unique', 'legendary']);
  assertEq(GRADE_NAMES, { rare: '레어', epic: '에픽', unique: '유니크', legendary: '레전드리' });
  assertEq(Object.keys(LINE_TYPES).sort(), ['atk_pct', 'boss_pct', 'combo_pct', 'gold_pct', 'heal_on_kill', 'taken_pct', 'time_pct', 'type_pct']);
  for (const [k, t] of Object.entries(LINE_TYPES)) {
    assert(typeof t.label === 'string' && t.label.length > 0, k);
    assertEq(t.values.length, 4, k);
    t.values.forEach((v, i) => assert(Number.isFinite(v) && v > 0 && (i === 0 || v > t.values[i - 1]), `${k} ${i}`));
  }
  assert(LINE_TYPES.taken_pct.values[3] < 0.5, 'damage reduction stays sane');
  assertEq(Object.keys(QTYPES).sort(), ['kana', 'kanji', 'reading', 'writing', 'yoji']);
  const total = Object.values(LINE_TYPES).reduce((s, t) => s + t.weight, 0);
  const share = LINE_TYPES.atk_pct.weight / total;
  assert(share >= 0.18 && share <= 0.22, `atk share ${share}`);
  const res = (1 + LINE_TYPES.atk_pct.values[3]) ** 3 * RESONANCE_MUL;
  assert(res > 3.2 && res < 3.6, `resonance total ${res}`);
  assertEq(GRADE_UP_P, { rare: 0.15, epic: 0.06, unique: 0.02 });
  assertEq(NEW_WEAPON_POTENTIAL_P, 0.25);
});

test('lineText formats a line in Korean', () => {
  assertEq(lineText(L('atk_pct', 'legendary')), `공격력 +${Math.round(LINE_TYPES.atk_pct.values[3] * 100)}%`);
  assert(lineText(L('type_pct', 'rare', { qtype: 'yoji' })).includes('사자성어'));
  assert(lineText(L('taken_pct', 'rare')).includes('받는 피해'));
});

// ---- rollPotential ----
test('rollPotential: 3 lines, line 1 at the grade, lines 2-3 at grade 20% else one lower', () => {
  const rng = makeRng(123);
  const N = 20000;
  for (const grade of GRADES) {
    let same = 0, lower = 0, atk = 0, lines = 0;
    const gi = GRADES.indexOf(grade);
    for (let n = 0; n < N / 4; n++) {
      const p = rollPotential(rng, grade);
      assertEq(p.grade, grade); assertEq(p.lines.length, 3);
      assertEq(p.lines[0].grade, grade, 'line 1 at grade');
      for (const [i, l] of p.lines.entries()) {
        assert(LINE_TYPES[l.type], l.type);
        assertEq(l.value, LINE_TYPES[l.type].values[GRADES.indexOf(l.grade)], 'value from table');
        if (l.type === 'type_pct') assert(QTYPES[l.qtype], 'qtype'); else assert(!('qtype' in l), 'no stray qtype');
        lines++; if (l.type === 'atk_pct') atk++;
        if (i === 0) continue;
        if (l.grade === grade) same++;
        else { assertEq(GRADES.indexOf(l.grade), gi - 1, 'one grade lower'); lower++; }
      }
    }
    if (grade === 'rare') { assertEq(lower, 0, 'rare floor'); assertEq(same, N / 2); }
    else { const f = same / (same + lower); assert(Math.abs(f - 0.2) < 0.03, `${grade} same-grade share ${f}`); }
    assert(Math.abs(atk / lines - 0.2) < 0.02, `atk share ${atk / lines}`);
  }
  assertEq(rollPotential(makeRng(5), 'epic'), rollPotential(makeRng(5), 'epic'), 'deterministic');
});

test('25% of new weapons roll a rare potential', () => {
  const rng = makeRng(77);
  let hits = 0;
  const N = 20000;
  for (let n = 0; n < N; n++) { const p = rollNewWeaponPotential(rng); if (p) { hits++; assertEq(p.grade, 'rare'); } }
  assert(Math.abs(hits / N - 0.25) < 0.015, `rate ${hits / N}`);
});

// ---- resonance ----
test('triple resonance: only legendary with 3 attack% lines', () => {
  assert(isTripleResonance(pot('legendary', [L('atk_pct', 'legendary'), L('atk_pct', 'unique'), L('atk_pct', 'legendary')])));
  assert(!isTripleResonance(pot('legendary', [L('atk_pct', 'legendary'), L('atk_pct', 'legendary'), L('boss_pct', 'legendary')])), '2 atk lines');
  assert(!isTripleResonance(pot('unique', [L('atk_pct', 'unique'), L('atk_pct', 'unique'), L('atk_pct', 'unique')])), 'unique');
  assert(!isTripleResonance(pot('epic', [L('atk_pct', 'epic'), L('atk_pct', 'epic'), L('atk_pct', 'epic')])), 'epic');
  assert(!isTripleResonance(null)); assert(!isTripleResonance(pot('legendary', [L('atk_pct', 'legendary')])), 'short');
});

// ---- hooks ----
test('potentialHooks math: per-line multiplicative, summed heal, resonance x1.5', () => {
  const a = LINE_TYPES.atk_pct.values, c = LINE_TYPES.combo_pct.values, ty = LINE_TYPES.type_pct.values, b = LINE_TYPES.boss_pct.values;
  const h = potentialHooks(pot('epic', [L('atk_pct', 'epic'), L('combo_pct', 'rare'), L('type_pct', 'rare', { qtype: 'kanji' })]));
  const ctx = (o) => ({ combo: 0, item: { type: 'reading' }, enemy: { boss: false }, ...o });
  const close = (x, y, m) => assert(Math.abs(x - y) < 1e-9, `${m}: ${x} vs ${y}`);
  close(h.damageMul(ctx()), 1 + a[1], 'atk only');
  close(h.damageMul(ctx({ combo: 4 })), (1 + a[1]) * (1 + 4 * c[0]), 'combo');
  close(h.damageMul(ctx({ item: { type: 'kanji_kun' } })), (1 + a[1]) * (1 + ty[0]), 'kanji type');
  close(h.damageMul(ctx({ item: null })), 1 + a[1], 'no item');
  assertEq(h.timeMul({}), 1); assertEq(h.goldMul({}), 1); assertEq(h.damageTakenMul({}), 1); assertEq(h.healOnKill({}), 0);
  const g = potentialHooks(pot('unique', [L('time_pct', 'unique'), L('gold_pct', 'epic'), L('taken_pct', 'epic')]));
  close(g.timeMul({}), 1 + LINE_TYPES.time_pct.values[2], 'time');
  close(g.goldMul({}), 1 + LINE_TYPES.gold_pct.values[1], 'gold');
  close(g.damageTakenMul({}), 1 - LINE_TYPES.taken_pct.values[1], 'taken');
  const k = potentialHooks(pot('rare', [L('heal_on_kill', 'rare'), L('heal_on_kill', 'rare'), L('boss_pct', 'rare')]));
  close(k.healOnKill({}), 2 * LINE_TYPES.heal_on_kill.values[0], 'heal summed');
  close(k.damageMul(ctx({ enemy: { boss: true } })), 1 + b[0], 'boss');
  close(k.damageMul(ctx()), 1, 'not boss');
  const r = potentialHooks(pot('legendary', [L('atk_pct', 'legendary'), L('atk_pct', 'legendary'), L('atk_pct', 'legendary')]));
  close(r.damageMul(ctx()), (1 + a[3]) ** 3 * 1.5, 'resonance');
  assert(r.damageMul(ctx()) > 3.2 && r.damageMul(ctx()) < 3.6);
  assertEq(potentialHooks(null), {});
});

test('weapon potential applies through hookItems in combat, gold and heal on kill', () => {
  let r = newRun('adventurer', 0, defaultMeta(), 1);
  const p = pot('legendary', [L('atk_pct', 'legendary'), L('gold_pct', 'legendary'), L('heal_on_kill', 'legendary')]);
  const plain = equipItem(r, 'kana_hammer');
  const withP = equipItem(r, 'kana_hammer', p);
  assertEq(weaponId(withP), 'kana_hammer'); assertEq(weaponOf(withP), { id: 'kana_hammer', potential: p });
  assertEq(equipId(withP, 'weapon'), 'kana_hammer'); assertEq(equipId(withP, 'armor'), null);
  assertEq(ownedItems(withP).map(i => i.id), ['kana_hammer'], 'ownedItems stays real items');
  assertEq(hookItems(withP).length, 2); assertEq(hookItems(plain).length, 1);
  assertEq(killGold({ ...withP, floor: 1 }), Math.round(killGold({ ...plain, floor: 1 }) * (1 + LINE_TYPES.gold_pct.values[3])));
  const q = { item: { id: 'x', type: 'reading' }, isWrongNote: false, character: CHARACTERS.adventurer };
  const b = setQuestion(startBattle({ hp: 10, maxHp: 100, atk: 10 }, { name: 'e', hp: 1000, maxHp: 1000, atk: 5, boss: false }), 'x', { choices: ['a', 'b', 'c', 'd'], answerIndex: 0 });
  const d0 = answer(b, 0, { ...q, ownedItems: hookItems(plain) }).result.damageDealt;
  const d1 = answer(b, 0, { ...q, ownedItems: hookItems(withP) }).result.damageDealt;
  assertEq(d0, 10); assertEq(d1, Math.round(10 * (1 + LINE_TYPES.atk_pct.values[3])));
  const kill = answer({ ...b, enemy: { ...b.enemy, hp: 3 } }, 0, { ...q, ownedItems: hookItems(withP) });
  assert(kill.result.killed);
  assertEq(kill.battle.player.hp, 10 + Math.round(100 * LINE_TYPES.heal_on_kill.values[3]));
  assertEq(kill.result.healed, Math.round(100 * LINE_TYPES.heal_on_kill.values[3]));
  const full = answer({ ...b, player: { ...b.player, hp: 99 }, enemy: { ...b.enemy, hp: 3 } }, 0, { ...q, ownedItems: hookItems(withP) });
  assertEq(full.battle.player.hp, 100, 'capped at max');
  const noHeal = answer({ ...b, enemy: { ...b.enemy, hp: 3 } }, 0, { ...q, ownedItems: hookItems(plain) });
  assertEq(noHeal.battle.player.hp, 10);
});

// ---- awakening ----
test('awaken: rejections return the same run; canAwaken explains in Korean', () => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1000 };
  assertEq(canAwaken(m), null);
  const notM = { ...m, status: 'battle' };
  assert(awaken(notM) === notM); assert(typeof canAwaken(notM) === 'string' && canAwaken(notM).length > 0);
  const noW = { ...m, equip: { ...m.equip, weapon: null } };
  assert(awaken(noW) === noW); assert(canAwaken(noW).includes('무기'));
  const poor = { ...m, gold: awakenCost(m) - 1 };
  assert(awaken(poor) === poor); assert(canAwaken(poor).includes('골드'));
});

test('awaken: creates a rare potential first, cost escalates per visit and scales with zone', () => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1000 };
  const c0 = awakenCost(m);
  assert(c0 >= 10 && c0 <= 40, `base ${c0}`);
  const a = awaken(m);
  assertEq(a.gold, 1000 - c0); assertEq(a.merchant.awakenCount, 1);
  assertEq(weaponOf(a).potential.grade, 'rare'); assertEq(weaponOf(a).id, 'iron_sword');
  assertEq(a.merchant.lastAwaken, { before: null, after: weaponOf(a).potential, gradeUp: false, resonance: false });
  assert(a.rngState !== m.rngState, 'rng advanced');
  assertEq(awakenCost(a), c0 * 2);
  const b = awaken(a);
  assertEq(b.gold, a.gold - c0 * 2); assertEq(awakenCost(b), c0 * 3);
  assertEq(b.merchant.lastAwaken.before, weaponOf(a).potential);
  assertEq(b.merchant.lastAwaken.after, weaponOf(b).potential);
  const z4 = { ...toMerchant(3, 4, (r) => equipItem(r, 'iron_sword')), gold: 1000 };
  assert(awakenCost(z4) > c0, 'zone scaling');
  assertEq(awaken(m), awaken(m), 'deterministic');
  // a fresh merchant visit starts the count again
  assertEq(toMerchant(4, 0, (r) => equipItem(r, 'iron_sword')).merchant.awakenCount, 0);
});

test('awaken: grade-up odds 15% / 6% / 2%, legendary stays, lines rerolled at the new grade', () => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1e9 };
  const at = (grade) => equipItem(m, 'iron_sword', rollPotential(makeRng(9), grade));
  const N = 12000;
  for (const [from, to, p, tol] of [['rare', 'epic', 0.15, 0.015], ['epic', 'unique', 0.06, 0.01], ['unique', 'legendary', 0.02, 0.005]]) {
    const base = at(from);
    let ups = 0;
    for (let s = 1; s <= N; s++) {
      const r = awaken({ ...base, rngState: s });
      const after = weaponOf(r).potential;
      assert(after.grade === from || after.grade === to, after.grade);
      assertEq(r.merchant.lastAwaken.gradeUp, after.grade !== from);
      assertEq(after.lines[0].grade, after.grade, 'line 1 at new grade');
      if (after.grade === to) ups++;
    }
    assert(Math.abs(ups / N - p) < tol, `${from}->${to} ${ups / N}`);
  }
  const leg = at('legendary');
  for (let s = 1; s <= 200; s++) assertEq(weaponOf(awaken({ ...leg, rngState: s })).potential.grade, 'legendary');
});

test('awaken: lastAwaken.resonance flags a triple-resonance result', () => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1e9 };
  const leg = equipItem(m, 'iron_sword', rollPotential(makeRng(9), 'legendary'));
  // A legendary stone has no grade-up roll, so the roll is exactly rollPotential(rngFromState(seed), 'legendary'):
  // pick the seed by checking that cheap pure roll (independent of the line weights/values) and awaken with it.
  let seed = null;
  for (let s = 1; s < 1e6 && seed === null; s++) if (isTripleResonance(rollPotential(rngFromState(s), 'legendary'))) seed = s;
  assert(seed !== null, 'some seed resonates');
  const found = awaken({ ...leg, rngState: seed });
  assertEq(found.merchant.lastAwaken.resonance, true);
  assertEq(found.merchant.lastAwaken.after, rollPotential(rngFromState(seed), 'legendary'));
  assert(isTripleResonance(weaponOf(found).potential));
  // and a non-resonant result is not flagged
  const plain = awaken({ ...leg, rngState: seed + 1 });
  assertEq(plain.merchant.lastAwaken.resonance, isTripleResonance(weaponOf(plain).potential));
  // a directly built resonant result survives a migrate (save/load) with its flag
  const res = pot('legendary', [L('atk_pct', 'legendary'), L('atk_pct', 'unique'), L('atk_pct', 'legendary')]);
  const built = { ...found, equip: { ...found.equip, weapon: { id: 'iron_sword', potential: res } },
    merchant: { ...found.merchant, lastAwaken: { before: null, after: res, gradeUp: false, resonance: true } } };
  const mg = migrateRun(JSON.parse(JSON.stringify(built)));
  assertEq(mg.merchant.lastAwaken.resonance, true); assert(isTripleResonance(weaponOf(mg).potential));
});

test('awaken result is saved and survives a reload unchanged (no re-roll)', () => sandbox(() => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1000 };
  const a = awaken(awaken(m));
  assertEq(JSON.parse(JSON.stringify(a)), a);
  saveRun(a);
  const l = loadRun();
  assertEq(l, a);
  assertEq(migrateRun(a), a, 'idempotent');
  assertEq(awaken(l), awaken(a), 'same next roll after reload');
}));

// ---- migration / save ----
test('migrateRun: string weapon id -> {id, potential: null}; bad potentials dropped', () => {
  const base = newRun('adventurer', 1, defaultMeta(), 1);
  const m = migrateRun({ ...base, equip: { weapon: 'iron_sword', armor: 'chain_armor', accessory: null } });
  assertEq(m.equip, { weapon: { id: 'iron_sword', potential: null }, armor: 'chain_armor', accessory: null });
  assertEq(migrateRun(m), m, 'idempotent');
  const good = rollPotential(makeRng(4), 'unique');
  const cases = [
    [{ id: 'iron_sword', potential: good }, { id: 'iron_sword', potential: good }],
    [{ id: 'iron_sword' }, { id: 'iron_sword', potential: null }],
    [{ id: 'iron_sword', potential: { grade: 'mythic', lines: good.lines } }, { id: 'iron_sword', potential: null }],
    [{ id: 'iron_sword', potential: { grade: 'rare', lines: good.lines.slice(0, 2) } }, { id: 'iron_sword', potential: null }],
    [{ id: 'iron_sword', potential: { grade: 'rare', lines: [{ type: 'nope', grade: 'rare', value: 1 }, ...good.lines.slice(1)] } }, { id: 'iron_sword', potential: null }],
    [{ id: 'leather_armor', potential: good }, null],
    [{ id: 5 }, null],
    ['nope', null],
  ];
  for (const [w, want] of cases) assertEq(migrateRun({ ...base, equip: { weapon: w, armor: null, accessory: null } }).equip.weapon, want, JSON.stringify(w));
  // values are clamped to the table (a tampered 999% line becomes the table value for its grade)
  const tampered = { grade: 'rare', lines: [{ type: 'atk_pct', grade: 'rare', value: 9.99 }, L('gold_pct', 'rare'), L('type_pct', 'rare', { qtype: 'kana' })] };
  assertEq(sanitizePotential(tampered).lines[0].value, LINE_TYPES.atk_pct.values[0]);
  assertEq(sanitizePotential({ ...tampered, lines: [L('type_pct', 'rare', { qtype: 'x' }), ...tampered.lines.slice(1)] }), null, 'bad qtype');
  assertEq(sanitizePotential({ grade: 'rare', lines: [L('atk_pct', 'epic'), L('atk_pct', 'rare'), L('atk_pct', 'rare')] }), null, 'line above grade');
});

test('migrateRun keeps awakening and offer potentials (refresh safety)', () => {
  const m = { ...toMerchant(3, 0, (r) => equipItem(r, 'iron_sword')), gold: 1000 };
  const a = awaken(m);
  assertEq(migrateRun(a).merchant, a.merchant);
  const junk = { ...a, merchant: { ...a.merchant, awakenCount: -3, lastAwaken: 'x', stockPotentials: { nope: 1, iron_sword: 'x' } } };
  const j = migrateRun(junk).merchant;
  assertEq(j.awakenCount, 0); assertEq(j.lastAwaken, null); assertEq(j.stockPotentials, {});
  const old = { ...m, merchant: { stock: m.merchant.stock, sold: [], spinsLeft: 2, lastSpin: null } };
  const o = migrateRun(old).merchant;
  assertEq(o.awakenCount, 0); assertEq(o.lastAwaken, null); assertEq(o.stockPotentials, {});
});

test('loadRun accepts both weapon shapes and rejects malformed ones', () => sandbox(() => {
  const good = startFloor(newRun('adventurer', 1, defaultMeta(), 5));
  localStorage.setItem(KR, JSON.stringify({ ...good, equip: { weapon: 'iron_sword', armor: null, accessory: null } }));
  assertEq(loadRun().equip.weapon, { id: 'iron_sword', potential: null }, 'old string save');
  const p = rollPotential(makeRng(2), 'epic');
  localStorage.setItem(KR, JSON.stringify({ ...good, equip: { weapon: { id: 'iron_sword', potential: p }, armor: null, accessory: null } }));
  assertEq(loadRun().equip.weapon, { id: 'iron_sword', potential: p });
  for (const w of [5, [], { id: 3 }, { potential: null }]) {
    localStorage.setItem(KR, JSON.stringify({ ...good, equip: { weapon: w, armor: null, accessory: null } }));
    assertEq(loadRun(), null, JSON.stringify(w));
  }
  localStorage.setItem(KR, JSON.stringify({ ...good, equip: { weapon: null, armor: { id: 'chain_armor' }, accessory: null } }));
  assertEq(loadRun(), null, 'armor stays a string id');
}));

// ---- sources of new weapons ----
test('reward weapons carry a pre-rolled potential (~25%) that chooseReward equips', () => {
  const r0 = newRun('adventurer', 0, defaultMeta(), 1);
  let weapons = 0, withP = 0, checked = false;
  for (let s = 1; s <= 3000; s++) {
    const w = afterBattle(startFloor({ ...r0, rngState: s }), true);
    const pp = w.pendingPotentials;
    assert(pp && typeof pp === 'object', 'pendingPotentials');
    for (const id of Object.keys(pp)) { assert(w.pendingRewards.includes(id) && getItem(id).kind === 'weapon', id); assertEq(pp[id].grade, 'rare'); }
    for (const id of w.pendingRewards.filter(id => getItem(id).kind === 'weapon')) {
      weapons++;
      if (pp[id]) {
        withP++;
        if (!checked) { checked = true; const c = chooseReward(w, id); assertEq(weaponOf(c), { id, potential: pp[id] }); assertEq(c.pendingPotentials, null); }
      } else if (s < 50) assertEq(weaponOf(chooseReward(w, id)), { id, potential: null });
    }
  }
  assert(checked, 'some reward weapon had a potential');
  assert(Math.abs(withP / weapons - 0.25) < 0.04, `reward rate ${withP / weapons}`);
});

test('merchant weapons carry a pre-rolled potential (~25%) that buy equips', () => {
  let weapons = 0, withP = 0, checked = false;
  for (let s = 1; s <= 1500; s++) {
    const m = toMerchant(s);
    const sp = m.merchant.stockPotentials;
    assert(sp && typeof sp === 'object');
    for (const id of Object.keys(sp)) assert(m.merchant.stock.includes(id) && getItem(id).kind === 'weapon', id);
    for (const id of m.merchant.stock.filter(id => getItem(id).kind === 'weapon')) {
      weapons++;
      if (sp[id]) {
        withP++;
        if (!checked) { checked = true; assertEq(weaponOf(buy({ ...m, gold: 1000 }, id)), { id, potential: sp[id] }); }
      }
    }
  }
  assert(checked);
  assert(Math.abs(withP / weapons - 0.25) < 0.05, `stock rate ${withP / weapons}`);
});

test('meta start weapon rolls a potential ~25% with the run rng', () => {
  let m = { ...defaultMeta(), points: 1000 };
  m = buyUnlock(m, 'start_weapon');
  let hits = 0;
  const N = 2000;
  for (let s = 1; s <= N; s++) {
    const r = newRun('adventurer', 0, m, s);
    assertEq(weaponId(r), 'iron_sword');
    if (weaponOf(r).potential) { hits++; assertEq(weaponOf(r).potential.grade, 'rare'); }
  }
  assert(Math.abs(hits / N - 0.25) < 0.04, `start rate ${hits / N}`);
  assertEq(newRun('adventurer', 0, m, 9), newRun('adventurer', 0, m, 9));
});

test('addItem / equipItem without a potential equip a plain weapon; equipped weapon id is not stocked', () => {
  const r = addItem(newRun('adventurer', 0, defaultMeta(), 1), 'iron_sword');
  assertEq(r.equip.weapon, { id: 'iron_sword', potential: null });
  assertEq(weaponOf(newRun('adventurer', 0, defaultMeta(), 1)), null);
  assertEq(weaponId(newRun('adventurer', 0, defaultMeta(), 1)), null);
  for (let s = 1; s <= 100; s++) assert(!toMerchant(s, 0, (x) => equipItem(x, 'iron_sword', rollPotential(makeRng(1), 'rare'))).merchant.stock.includes('iron_sword'));
});
