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
  return { ...defaultMeta(), ...m };
}

export const saveRun = (run) => write(RUN_KEY, run);
export function loadRun() {
  const r = read(RUN_KEY);
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  if (!r.character || typeof r.zone !== 'number' || typeof r.floor !== 'number' || !r.player || typeof r.player !== 'object' || !r.status) return null;
  return r;
}
export function clearRun() { try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ } }
