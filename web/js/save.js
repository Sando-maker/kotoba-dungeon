import { defaultMeta } from './meta.js';
import { B } from './balance.js';
import { CHARACTERS, HUMAN_CLASSES, isGender } from './characters.js';
import { migrateRun } from './run.js';
import { isDifficulty, DEFAULT_DIFFICULTY } from './difficulty.js';

const isZone = (z) => Number.isInteger(z) && z >= 0 && z <= 7;

const META_KEY = 'jrl.meta.v1';
const RUN_KEY = 'jrl.run.v1';

const read = (key) => {
  try { const s = localStorage.getItem(key); return s === null ? null : JSON.parse(s); } catch (e) { return null; }
};
// Called with the error whenever a save write fails (storage disabled, full, private mode…).
let onSaveFail = null;
export function setSaveFailHandler(fn) { onSaveFail = fn; }
const write = (key, v) => {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) {
    if (onSaveFail) { try { onSaveFail(e); } catch (_) { /* never break the game over a notice */ } }
    return false;
  }
};

export const saveMeta = (meta) => write(META_KEY, meta);
export function loadMeta() {
  const m = read(META_KEY);
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.version !== 1) return defaultMeta();
  const d = defaultMeta();
  const out = { ...d, ...m };
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const numArr = (v) => Array.isArray(v) && v.every(x => Number.isFinite(x));
  for (const k of Object.keys(d)) {
    const v = out[k], dv = d[k];
    let ok;
    if (Array.isArray(dv)) ok = k === 'unlocks' ? Array.isArray(v) && v.every(x => typeof x === 'string') : numArr(v);
    else if (isObj(dv)) ok = isObj(v);
    else if (typeof dv === 'number') ok = Number.isFinite(v);
    else ok = typeof v === typeof dv;
    if (!ok) out[k] = dv;
  }
  if (!isDifficulty(out.lastDifficulty)) out.lastDifficulty = DEFAULT_DIFFICULTY;
  // best: keep valid difficulties with integer zone 0..7 and floor 1..floorsPerZone; cleared becomes a boolean.
  out.best = Object.fromEntries(Object.entries(out.best)
    .filter(([d, b]) => isDifficulty(d) && isObj(b) && isZone(b.zone) && Number.isInteger(b.floor) && b.floor >= 1 && b.floor <= B.floorsPerZone)
    .map(([d, b]) => [d, { zone: b.zone, floor: b.floor, cleared: !!b.cleared }]));
  out.lastGender = Object.fromEntries(Object.entries(out.lastGender).filter(([id, g]) => HUMAN_CLASSES.includes(id) && isGender(g)));
  out.unlockedZones = [...new Set([0, ...out.unlockedZones.filter(isZone)])].sort((a, b) => a - b);
  out.clearedZones = [...new Set(out.clearedZones.filter(isZone))];
  return out;
}

export const saveRun = (run) => write(RUN_KEY, run);
export function loadRun() {
  const r = read(RUN_KEY);
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  if (!r.character || !r.player || typeof r.player !== 'object' || !r.status) return null;
  if (!['zone', 'floor', 'level', 'rngState'].every(k => Number.isFinite(r[k]))) return null;
  if (!['wrongThisRun', 'zonesClearedThisRun'].every(k => Array.isArray(r[k]))) return null;
  // Inventory: a legacy `items` array or the equipment fields; any field present must be well-typed.
  const has = (k) => Object.prototype.hasOwnProperty.call(r, k);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const idList = (v) => Array.isArray(v) && v.every(x => typeof x === 'string');
  if (has('items') && !idList(r.items)) return null;
  if (['abilities', 'tools', 'powers'].some(k => has(k) && !idList(r[k]))) return null;
  if (has('gold') && !Number.isFinite(r.gold)) return null;
  if (has('powerUses') && !isObj(r.powerUses)) return null;
  // equip.weapon: a string id (old saves) or {id, potential}; other slots: string ids. Potentials are sanitised by migrateRun.
  const isWeapon = (v) => v === null || v === undefined || typeof v === 'string' || (isObj(v) && typeof v.id === 'string');
  if (has('equip') && (!isObj(r.equip) || !isWeapon(r.equip.weapon)
    || !Object.entries(r.equip).every(([k, v]) => k === 'weapon' || v === null || typeof v === 'string'))) return null;
  if (!['hp', 'maxHp', 'atk'].every(k => Number.isFinite(r.player[k]))) return null;
  if (!Object.prototype.hasOwnProperty.call(CHARACTERS, r.character)) return null;
  if (!isZone(r.zone) || !Number.isInteger(r.floor) || r.floor < 1 || r.floor > B.floorsPerZone) return null;
  if (r.battle !== null && r.battle !== undefined) {
    if (typeof r.battle !== 'object' || !r.battle.player || !r.battle.enemy) return null;
    const q = r.battle.question;
    if (q !== null && q !== undefined) {
      if (typeof q !== 'object' || typeof q.itemId !== 'string' || !Array.isArray(q.choices) || q.choices.length !== 4) return null;
      if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3 || typeof q.choices[q.answerIndex] !== 'string') return null;
    }
  }
  return migrateRun(r);
}
export function clearRun() { try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ } }
