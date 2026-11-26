import { B } from './balance.js';

const cache = new Map();

export async function loadZone(zone) {
  if (cache.has(zone)) return cache.get(zone);
  const url = new URL(`../data/zone${zone}.json`, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load zone ${zone}: HTTP ${res.status} (${url})`);
  const data = await res.json();
  cache.set(zone, data);
  return data;
}

export function pickItem(zoneData, rng, wrongNotes = {}, excludeIds) {
  let items = zoneData.items;
  if (excludeIds && excludeIds.size) {
    const rest = items.filter((it) => !excludeIds.has(it.id));
    if (rest.length) items = rest;
  }
  const w = items.map((it) => ((wrongNotes && wrongNotes[it.id] > 0) ? B.wrongNoteWeight : 1));
  let r = rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= w[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export function buildChoices(item, rng, removeCount = 0) {
  const pool = [...new Set(item.distractors)].filter((d) => d !== item.answer);
  const wrong = rng.shuffle(pool).slice(0, 3);
  const choices = rng.shuffle([item.answer, ...wrong]);
  const answerIndex = choices.indexOf(item.answer);
  const idxs = rng.shuffle(choices.map((_, i) => i).filter((i) => i !== answerIndex));
  for (const i of idxs.slice(0, removeCount)) choices[i] = null;
  return { choices, answerIndex };
}
