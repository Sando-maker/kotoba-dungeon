import { defaultMeta } from './meta.js';

const META_KEY = 'jrl.meta.v1';
const RUN_KEY = 'jrl.run.v1';

const read = (key) => {
  try { const s = localStorage.getItem(key); return s === null ? null : JSON.parse(s); } catch (e) { return null; }
};
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };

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
  if (!out.unlockedZones.length) out.unlockedZones = d.unlockedZones;
  return out;
}

export const saveRun = (run) => write(RUN_KEY, run);
export function loadRun() {
  const r = read(RUN_KEY);
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  if (!r.character || !r.player || typeof r.player !== 'object' || !r.status) return null;
  if (!['zone', 'floor', 'level', 'rngState'].every(k => Number.isFinite(r[k]))) return null;
  if (!['items', 'wrongThisRun', 'zonesClearedThisRun'].every(k => Array.isArray(r[k]))) return null;
  if (!['hp', 'maxHp', 'atk'].every(k => Number.isFinite(r.player[k]))) return null;
  if (r.battle !== null && r.battle !== undefined && (typeof r.battle !== 'object' || !r.battle.player || !r.battle.enemy)) return null;
  return r;
}
export function clearRun() { try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ } }
