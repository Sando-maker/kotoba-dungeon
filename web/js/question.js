import { B } from './balance.js';

// zone -> Promise<zoneData>. Caching the promise (not the result) lets concurrent callers
// (prefetch + ensureZone) share one fetch; a failed load is evicted so it can be retried.
const cache = new Map();

export function loadZone(zone) {
  if (cache.has(zone)) return cache.get(zone);
  const p = (async () => {
    const url = new URL(`../data/zone${zone}.json`, import.meta.url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load zone ${zone}: HTTP ${res.status} (${url})`);
    return res.json();
  })();
  cache.set(zone, p);
  p.catch(() => { if (cache.get(zone) === p) cache.delete(zone); });
  return p;
}

// Wrong-note review: when the zone has noted items, one of them is drawn with a fixed
// probability (B.wrongNoteChance) regardless of zone size; otherwise uniform over the rest.
export function pickItem(zoneData, rng, wrongNotes = {}, excludeIds) {
  let items = zoneData.items;
  if (excludeIds && excludeIds.size) {
    const rest = items.filter((it) => !excludeIds.has(it.id));
    if (rest.length) items = rest;
  }
  const noted = [], plain = [];
  for (const it of items) ((wrongNotes && wrongNotes[it.id] > 0) ? noted : plain).push(it);
  if (noted.length && (!plain.length || rng.next() < B.wrongNoteChance)) return noted[rng.int(noted.length)];
  return plain[rng.int(plain.length)];
}

// ---------- distractor selection ----------
const chars = (s) => Array.from(String(s));

export function editDistance(a, b) {
  const x = chars(a), y = chars(b);
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)));
    }
    prev = cur;
  }
  return prev[y.length];
}

// Each choice's total edit distance to the other choices (the "centroid" heuristic).
export function totalDistances(choices) {
  return choices.map((c, i) => choices.reduce((s, o, j) => (i === j ? s : s + editDistance(c, o)), 0));
}

const hasOkuri = (s) => String(s).includes('（');

// Lower is better; >= 100 means the answer is the unique centroid (guessable).
function tripleScore(answer, tri, type, mutationLike) {
  const T = totalDistances([answer, ...tri]);
  const m = Math.min(...T);
  const mins = T.reduce((a, t, i) => (t === m ? [...a, i] : a), []);
  let s = 0;
  if (mins.length === 1 && mins[0] === 0) s += 100;
  else if (mutationLike && mins.includes(0)) s += mins.length === 2 ? 4 : mins.length === 3 ? 1 : 0;
  // kanji_kun okurigana tell: （…） on the answer but not the distractors, or vice versa.
  s += 10 * tri.filter((d) => hasOkuri(d) !== hasOkuri(answer)).length;
  const la = chars(answer).length;
  s += 3 * tri.reduce((acc, d) => acc + Math.max(0, Math.abs(chars(d).length - la) - 1), 0);
  if (type === 'writing') {
    // Prefer distractors that alter the same character position(s) as each other.
    const a = chars(answer), pos = new Set();
    for (const d of tri) {
      const c = chars(d);
      if (c.length !== a.length) { pos.add(-1); continue; }
      c.forEach((ch, i) => { if (ch !== a[i]) pos.add(i); });
    }
    s += Math.max(0, pos.size - 1);
  }
  return s;
}

// Choose 3 wrong answers so the answer's "shape" (edit-distance centroid, okurigana,
// length) does not give it away. Ties among the best-scoring triples are broken by rng.
function pickDistractors(item, rng) {
  const pool = [...new Set(item.distractors)].filter((d) => d !== item.answer);
  if (pool.length <= 3) return rng.shuffle(pool);
  // Mutation-style pools (most distractors one edit away) need tie-avoidance too.
  const mutationLike = pool.filter((d) => editDistance(d, item.answer) <= 1).length >= 3;
  let best = Infinity, picks = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const tri = [pool[i], pool[j], pool[k]];
        const s = tripleScore(item.answer, tri, item.type, mutationLike);
        if (s < best) { best = s; picks = [tri]; } else if (s === best) picks.push(tri);
      }
    }
  }
  return picks[rng.int(picks.length)];
}

export function buildChoices(item, rng, removeCount = 0) {
  const wrong = pickDistractors(item, rng);
  const choices = rng.shuffle([item.answer, ...wrong]);
  const answerIndex = choices.indexOf(item.answer);
  const idxs = rng.shuffle(choices.map((_, i) => i).filter((i) => i !== answerIndex));
  for (const i of idxs.slice(0, removeCount)) choices[i] = null;
  return { choices, answerIndex };
}
