// Persistent cross-run progress. All functions are pure and return new objects.
import { B } from './balance.js';
import { HUMAN_CLASSES, isGender } from './characters.js';

export function defaultMeta() {
  return { version: 1, totalExp: 0, points: 0, unlockedZones: [0], clearedZones: [], unlocks: [], wrongNotes: {}, placementDone: false,
    lastGender: {} }; // {charId: 'f'|'m'} — the gender last used per human class (cosmetic)
}

// Remember the gender chosen for a human class (no-op for other characters).
export function rememberGender(meta, charId, gender) {
  if (!HUMAN_CLASSES.includes(charId) || !isGender(gender)) return meta;
  return { ...meta, lastGender: { ...(meta.lastGender || {}), [charId]: gender } };
}

export const META_UNLOCKS = [
  { id: 'start_potion', name: '시작 물약', desc: '런을 물약 1개와 함께 시작한다.', cost: 30, effect: { startItem: 'potion' } },
  { id: 'hp_plus', name: '체력 +10', desc: '최대 체력이 10 늘어난다.', cost: 50, effect: { maxHp: 10 } },
  { id: 'atk_plus', name: '공격력 +2', desc: '공격력이 2 늘어난다.', cost: 60, effect: { atk: 2 } },
  { id: 'start_weapon', name: '시작 무기', desc: '런을 철검과 함께 시작한다.', cost: 80, effect: { startItem: 'iron_sword' } },
  { id: 'start_eraser', name: '시작 지우개', desc: '런을 지우개 1개와 함께 시작한다.', cost: 40, effect: { startItem: 'eraser' } },
];

export function recordAnswer(meta, itemId, correct) {
  const wrongNotes = { ...meta.wrongNotes };
  if (!correct) wrongNotes[itemId] = B.wrongNoteClearAfter;
  else if (itemId in wrongNotes) {
    const left = wrongNotes[itemId] - 1;
    if (left <= 0) delete wrongNotes[itemId]; else wrongNotes[itemId] = left;
  }
  return { ...meta, wrongNotes };
}

export function onZoneCleared(meta, zone) {
  const clearedZones = meta.clearedZones.includes(zone) ? meta.clearedZones : [...meta.clearedZones, zone];
  const next = zone + 1;
  const unlockedZones = next <= 7 && !meta.unlockedZones.includes(next) ? [...meta.unlockedZones, next] : meta.unlockedZones;
  return { ...meta, clearedZones, unlockedZones };
}

export function applyPlacement(meta, maxZone) {
  const top = Math.min(maxZone, 6);
  const set = new Set(meta.unlockedZones);
  for (let z = 0; z <= top; z++) set.add(z);
  return { ...meta, unlockedZones: [...set].sort((a, b) => a - b), placementDone: true };
}

export function endRun(meta, run) {
  let m = { ...meta, totalExp: meta.totalExp + run.expGained, points: meta.points + run.expGained };
  for (const z of run.zonesClearedThisRun) m = onZoneCleared(m, z);
  return m;
}

export function buyUnlock(meta, id) {
  const u = META_UNLOCKS.find(x => x.id === id);
  if (!u || meta.unlocks.includes(id) || meta.points < u.cost) return meta;
  return { ...meta, points: meta.points - u.cost, unlocks: [...meta.unlocks, id] };
}
