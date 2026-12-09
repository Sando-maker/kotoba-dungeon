// Weapon potentials (잠재능력) and the awakening stone (각성석). Pure functions over plain JSON; rng from run.rngState.
// equip.weapon = {id, potential} where potential = {grade, lines: [line, line, line]} | null, and
// line = {type, grade, value, qtype?} (value is always LINE_TYPES[type].values[grade index]; qtype only for type_pct).
// Line rule: line 1 is at the potential's grade; lines 2-3 are at the grade with P = SAME_GRADE_P, else one grade
// lower (rare's "lower" is rare). Several lines of one type are allowed and stack.
// Hooks (potentialHooks): each damage line is its own damageMul factor (like separate items), time/gold lines multiply
// timeMul/goldMul, taken_pct lines multiply damageTakenMul by (1 − v), heal_on_kill lines are summed (healOnKill).
// Triple resonance (legendary + all 3 lines atk_pct) adds damageMul × RESONANCE_MUL: (1.31)^3 × 1.5 ≈ ×3.37.
import { rngFromState } from './rng.js';
import { CHARACTERS } from './characters.js';
import { powerPriceMul } from './powers.js';
import { difficultyOf } from './difficulty.js';

export const GRADES = ['rare', 'epic', 'unique', 'legendary'];
export const GRADE_NAMES = { rare: '레어', epic: '에픽', unique: '유니크', legendary: '레전드리' };

// values: [rare, epic, unique, legendary]; weight: relative roll weight (total 100, atk_pct = 20%).
export const LINE_TYPES = {
  atk_pct: { label: '공격력 %', weight: 20, values: [0.04, 0.08, 0.14, 0.31] },
  combo_pct: { label: '콤보당 공격력 %', weight: 12, values: [0.01, 0.015, 0.02, 0.03] },
  time_pct: { label: '제한시간 %', weight: 10, values: [0.08, 0.15, 0.25, 0.4] },
  gold_pct: { label: '골드 %', weight: 10, values: [0.1, 0.2, 0.35, 0.5] },
  taken_pct: { label: '받는 피해 감소 %', weight: 12, values: [0.03, 0.05, 0.08, 0.12] },
  type_pct: { label: '문제 유형 데미지 %', weight: 14, values: [0.08, 0.16, 0.28, 0.45] },
  heal_on_kill: { label: '처치 시 체력 회복 %', weight: 10, values: [0.02, 0.03, 0.05, 0.08] },
  boss_pct: { label: '보스 데미지 %', weight: 12, values: [0.08, 0.16, 0.28, 0.45] },
};
// type_pct targets: question types each qtype covers.
export const QTYPES = {
  reading: { label: '읽기', types: ['reading'] },
  writing: { label: '쓰기', types: ['writing'] },
  kanji: { label: '한자', types: ['kanji_on', 'kanji_kun'] },
  yoji: { label: '사자성어', types: ['yoji'] },
  kana: { label: '가나', types: ['kana'] },
};
const QTYPE_IDS = Object.keys(QTYPES);
const TYPE_IDS = Object.keys(LINE_TYPES);
const WEIGHT_TOTAL = TYPE_IDS.reduce((s, k) => s + LINE_TYPES[k].weight, 0);

export const SAME_GRADE_P = 0.2;
export const GRADE_UP_P = { rare: 0.15, epic: 0.06, unique: 0.02 };
export const NEW_WEAPON_POTENTIAL_P = 0.25;
export const RESONANCE_MUL = 1.5;
// Awakening cost: round(AWAKEN_BASE × (1 + 0.5 × zone) × character priceMul × power priceMul (midas_touch)
//   × difficulty priceMul)
//   × (1 + uses this merchant visit);
// the base is two common items' price (zone 0: 40, 80, 120…; zone 4: 120, 240…), tuned with the balance simulator.
export const AWAKEN_BASE = 40;

const gIdx = (g) => GRADES.indexOf(g);
const lowerGrade = (g) => GRADES[Math.max(0, gIdx(g) - 1)];

function rollLine(rng, grade) {
  let x = rng.next() * WEIGHT_TOTAL;
  let type = TYPE_IDS[TYPE_IDS.length - 1];
  for (const k of TYPE_IDS) { x -= LINE_TYPES[k].weight; if (x < 0) { type = k; break; } }
  const line = { type, grade, value: LINE_TYPES[type].values[gIdx(grade)] };
  if (type === 'type_pct') line.qtype = QTYPE_IDS[rng.int(QTYPE_IDS.length)];
  return line;
}

export function rollPotential(rng, grade) {
  const g = GRADES.includes(grade) ? grade : 'rare';
  const lines = [rollLine(rng, g)];
  for (let n = 0; n < 2; n++) lines.push(rollLine(rng, rng.next() < SAME_GRADE_P ? g : lowerGrade(g)));
  return { grade: g, lines };
}

// A newly obtained weapon: rare potential with P = NEW_WEAPON_POTENTIAL_P, else null.
export const rollNewWeaponPotential = (rng) => (rng.next() < NEW_WEAPON_POTENTIAL_P ? rollPotential(rng, 'rare') : null);

export const isTripleResonance = (p) => !!p && p.grade === 'legendary' && Array.isArray(p.lines) && p.lines.length === 3
  && p.lines.every(l => l && l.type === 'atk_pct');

export function potentialHooks(p) {
  if (!p || !Array.isArray(p.lines)) return {};
  const lines = p.lines;
  const of = (t) => lines.filter(l => l.type === t);
  const prod = (ls, f) => ls.reduce((m, l) => m * f(l), 1);
  const res = isTripleResonance(p) ? RESONANCE_MUL : 1;
  const dmgLines = lines.filter(l => ['atk_pct', 'combo_pct', 'type_pct', 'boss_pct'].includes(l.type));
  return {
    damageMul: (c = {}) => res * prod(dmgLines, (l) => {
      if (l.type === 'atk_pct') return 1 + l.value;
      if (l.type === 'combo_pct') return 1 + l.value * (Number.isFinite(c.combo) ? c.combo : 0);
      if (l.type === 'type_pct') return c.item && QTYPES[l.qtype] && QTYPES[l.qtype].types.includes(c.item.type) ? 1 + l.value : 1;
      return c.enemy && c.enemy.boss ? 1 + l.value : 1; // boss_pct
    }),
    timeMul: () => prod(of('time_pct'), l => 1 + l.value),
    goldMul: () => prod(of('gold_pct'), l => 1 + l.value),
    damageTakenMul: () => prod(of('taken_pct'), l => 1 - l.value),
    healOnKill: () => of('heal_on_kill').reduce((s, l) => s + l.value, 0),
  };
}

// The pseudo item run.hookItems adds so the potential's hooks join every hook aggregation (null without a potential).
export const potentialItem = (p) => (p ? { id: 'weapon_potential', kind: 'potential', rarity: p.grade, name: '잠재능력', hooks: potentialHooks(p) } : null);

// Korean one-line description, e.g. "공격력 +31%", "사자성어 문제 데미지 +60%", "콤보당 공격력 +3%".
export function lineText(l) {
  const pct = `${Math.round(l.value * 1000) / 10}%`;
  switch (l.type) {
    case 'atk_pct': return `공격력 +${pct}`;
    case 'combo_pct': return `콤보당 공격력 +${pct}`;
    case 'time_pct': return `제한시간 +${pct}`;
    case 'gold_pct': return `골드 +${pct}`;
    case 'taken_pct': return `받는 피해 −${pct}`;
    case 'type_pct': return `${(QTYPES[l.qtype] || { label: '?' }).label} 문제 데미지 +${pct}`;
    case 'heal_on_kill': return `처치 시 체력 ${pct} 회복`;
    case 'boss_pct': return `보스 데미지 +${pct}`;
    default: return '';
  }
}

// A well-formed potential rebuilt from table values, or null. Rules: grade known; exactly 3 lines of known types;
// line 1 at the grade, lines 2-3 at the grade or one lower; type_pct needs a known qtype. Values come from the table.
export function sanitizePotential(p) {
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(p) || !GRADES.includes(p.grade) || !Array.isArray(p.lines) || p.lines.length !== 3) return null;
  const lines = [];
  for (const [i, l] of p.lines.entries()) {
    if (!isObj(l) || !LINE_TYPES[l.type] || !GRADES.includes(l.grade)) return null;
    const ok = i === 0 ? l.grade === p.grade : (l.grade === p.grade || l.grade === lowerGrade(p.grade));
    if (!ok) return null;
    const line = { type: l.type, grade: l.grade, value: LINE_TYPES[l.type].values[gIdx(l.grade)] };
    if (l.type === 'type_pct') { if (!QTYPES[l.qtype]) return null; line.qtype = l.qtype; }
    lines.push(line);
  }
  return { grade: p.grade, lines };
}

// equip.weapon readers (a legacy string id counts as a weapon without a potential).
export function weaponOf(run) {
  const w = run && run.equip ? run.equip.weapon : null;
  if (typeof w === 'string') return { id: w, potential: null };
  return w && typeof w === 'object' && typeof w.id === 'string' ? { id: w.id, potential: w.potential || null } : null;
}
export const weaponId = (run) => { const w = weaponOf(run); return w ? w.id : null; };

// ---- awakening stone (merchant service) ----
export function awakenCost(run) {
  const ch = CHARACTERS[run.character] || {};
  const mul = (Number.isFinite(ch.priceMul) ? ch.priceMul : 1) * powerPriceMul(run.powers) * difficultyOf(run.difficulty).priceMul;
  const base = Math.max(1, Math.round(AWAKEN_BASE * (1 + (run.zone || 0) * 0.5) * mul));
  const used = run.merchant && Number.isInteger(run.merchant.awakenCount) ? run.merchant.awakenCount : 0;
  return base * (1 + used);
}

// Why the stone cannot be used now (Korean), or null.
export function canAwaken(run) {
  if (run.status !== 'merchant' || !run.merchant) return '상인에게서만 쓸 수 있어요';
  if (!weaponOf(run)) return '장착한 무기가 없어요';
  if ((run.gold || 0) < awakenCost(run)) return '골드가 모자라요';
  return null;
}

// Use the stone on the equipped weapon. No potential -> a new rare one; else a grade-up roll (GRADE_UP_P) then all
// 3 lines rerolled at the (new) grade. Returns the run with gold − cost, merchant.awakenCount + 1 and
// merchant.lastAwaken = {before, after, gradeUp, resonance} — callers save it before animating, so a reload never
// re-rolls. Rejected (canAwaken) -> the same run.
export function awaken(run) {
  if (canAwaken(run) !== null) return run;
  const cost = awakenCost(run);
  const w = weaponOf(run);
  const before = w.potential || null;
  const rng = rngFromState(run.rngState);
  let grade = 'rare';
  if (before) {
    grade = before.grade;
    const p = GRADE_UP_P[grade];
    if (p !== undefined && rng.next() < p) grade = GRADES[gIdx(grade) + 1];
  }
  const after = rollPotential(rng, grade);
  const m = run.merchant;
  return {
    ...run, gold: run.gold - cost, rngState: rng.state(),
    equip: { ...run.equip, weapon: { id: w.id, potential: after } },
    merchant: {
      ...m, awakenCount: (Number.isInteger(m.awakenCount) ? m.awakenCount : 0) + 1,
      lastAwaken: { before, after, gradeUp: !!before && after.grade !== before.grade, resonance: isTripleResonance(after) },
    },
  };
}
