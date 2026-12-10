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

// Hit chance (for the answer, index 0) of guessing a choice with the smallest value:
// 1/k if the answer is among k tied minima, else 0.
function minHitP(vals) {
  const m = Math.min(...vals);
  return vals[0] === m ? 1 / vals.filter((v) => v === m).length : 0;
}
// Hit chance of "drop the unique minimum (if any), guess uniformly among the rest".
function antiMinHitP(vals) {
  const m = Math.min(...vals);
  const k = vals.filter((v) => v === m).length;
  if (k !== 1) return 1 / vals.length;
  return vals[0] === m ? 0 : 1 / (vals.length - 1);
}

// "Markedness" of a kana string: kana count plus dakuten/handakuten. Mutations mostly
// add voicing, っ or a long vowel, so the plainest choice is a natural guess too.
const VOICED = new Set(chars('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ'));
const marks = (s) => chars(String(s).replace(/[（）]/g, '')).reduce((n, ch) => n + 1 + (VOICED.has(ch) ? 1 : 0), 0);

// Okurigana: would `text` still read as `reading` if each kanji run could read anything?
// True for a wrong split that keeps the sound (美くしい for うつくしい), false when a kana
// changed (美じい). Mirrors sounds_like() in tools/okurigana.py.
const KANA_RUN = /^[ぁ-ゖ]+$/;
export function soundsLike(text, reading) {
  // Kana runs match themselves (hiragana needs no escaping), anything else any 1+ chars.
  const runs = String(text).match(/[ぁ-ゖ]+|[^ぁ-ゖ]+/gu) || [];
  const pat = runs.map((r) => (KANA_RUN.test(r) ? r : '.+')).join('');
  return new RegExp(`^${pat}$`, 'u').test(String(reading));
}

// Shape penalty of a triple, lower is better (guess heuristics are handled separately).
function shapeScore(answer, tri, type, prompt) {
  // kanji_kun okurigana tell: （…） on the answer but not the distractors, or vice versa.
  let s = 10 * tri.filter((d) => hasOkuri(d) !== hasOkuri(answer)).length;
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
  // Okurigana: within a cell, prefer a triple with a wrong split that still sounds like
  // the prompt (see pickDistractors for the stronger, rate-checked preference).
  if (type === 'okurigana' && !tri.some((d) => soundsLike(d, prompt))) s += 1;
  return s;
}

const CHANCE = 0.25;
const SHAPE_SLACK = 2; // a cell may cost this much shape penalty over the best triple
const COST_WEIGHT = 0.0005; // shape penalty vs squared deviation from chance
const MIX_STEPS = 200;

// Weights over cells (each {v: guess hit chances, best: shape cost}) minimising
//   sum_k (E[v_k] - CHANCE)^2 + COST_WEIGHT * E[best]
// on the simplex: Frank-Wolfe with exact line search (the objective is quadratic).
// Deterministic (ties go to the lowest index).
function mixWeights(cells) {
  const n = cells.length, K = cells[0].v.length;
  const w = new Array(n).fill(0);
  const m = new Array(K).fill(0);
  let cost = 0;
  for (let t = 0; t < MIX_STEPS; t++) {
    let s = 0, gs = Infinity;
    for (let i = 0; i < n; i++) {
      let g = COST_WEIGHT * cells[i].best;
      if (t > 0) for (let k = 0; k < K; k++) g += 2 * (m[k] - CHANCE) * cells[i].v[k];
      if (g < gs - 1e-12) { gs = g; s = i; }
    }
    let gamma = 1;
    if (t > 0) {
      let lin = COST_WEIGHT * (cells[s].best - cost), quad = 0;
      for (let k = 0; k < K; k++) {
        const d = cells[s].v[k] - m[k];
        lin += 2 * (m[k] - CHANCE) * d;
        quad += 2 * d * d;
      }
      if (lin >= 0) break; // no descent direction left: optimal
      gamma = quad > 0 ? Math.min(1, -lin / quad) : 1;
    }
    for (let i = 0; i < n; i++) w[i] *= 1 - gamma;
    w[s] += gamma;
    for (let k = 0; k < K; k++) m[k] += gamma * (cells[s].v[k] - m[k]);
    cost += gamma * (cells[s].best - cost);
  }
  return w;
}

// Choose 3 wrong answers so the answer's "shape" gives nothing away. Each triple is
// described by the hit chances of four blind guesses on the 4 choices: the edit-distance
// centroid (smallest total edit distance to the others), "anything but the unique
// centroid", the farthest choice (largest total distance) and the plainest choice
// (fewest kana + dakuten: mutations mostly add voicing, っ or a long vowel). Triples
// with the same four values form a cell; within a cell only the best-shaped triples
// (okurigana / length / writing-position penalties) are kept, and cells more than
// SHAPE_SLACK above the best are dropped. mixWeights then mixes cells so that, over
// repeated draws, every guess hits about 1 time in 4 as far as the pool allows. E.g. a
// decoy B with two of its own mutations (B is the centroid) is mixed about 3:1 with
// triples where the answer is the centroid; a 4-way tie is neutral on its own.
// A cell is drawn by weight, then a triple within it, both with rng.
// Cells (see above) of the triples from `pool` that pass `keep`.
function cellsOf(item, pool, keep) {
  const byKey = new Map();
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const tri = [pool[i], pool[j], pool[k]];
        if (keep && !keep(tri)) continue;
        const ch = [item.answer, ...tri];
        const T = totalDistances(ch);
        const v = [minHitP(T), antiMinHitP(T), minHitP(T.map((x) => -x)), minHitP(ch.map(marks))];
        const key = v.join('|');
        if (!byKey.has(key)) byKey.set(key, { v, best: Infinity, tris: [] });
        const cell = byKey.get(key);
        const s = shapeScore(item.answer, tri, item.type, item.prompt);
        if (s < cell.best) { cell.best = s; cell.tris = [tri]; } else if (s === cell.best) cell.tris.push(tri);
      }
    }
  }
  const all = [...byKey.values()];
  if (!all.length) return { cells: [], w: [], worst: Infinity };
  const top = Math.min(...all.map((x) => x.best)) + SHAPE_SLACK;
  const cells = all.filter((x) => x.best <= top);
  const w = mixWeights(cells);
  let worst = 0;
  for (let k = 0; k < cells[0].v.length; k++) worst = Math.max(worst, cells.reduce((acc, c, i) => acc + w[i] * c.v[k], 0));
  return { cells, w, worst };
}

// Okurigana: use only triples with a sound-alike wrong split (美くしい for うつくしい) when
// they can still be mixed to keep every guess at or below this hit rate; else all triples.
const OKURI_ALIKE_MAX = 0.3;

function pickDistractors(item, rng) {
  const pool = [...new Set(item.distractors)].filter((d) => d !== item.answer);
  if (pool.length <= 3) return rng.shuffle(pool);
  let mix = null;
  if (item.type === 'okurigana') {
    const alike = cellsOf(item, pool, (tri) => tri.some((d) => soundsLike(d, item.prompt)));
    if (alike.worst <= OKURI_ALIKE_MAX) mix = alike;
  }
  const { cells, w } = mix || cellsOf(item, pool, null);
  let u = rng.next(), pick = cells.length - 1;
  for (let i = 0; i < cells.length; i++) {
    if (w[i] <= 0) continue;
    pick = i;
    if (u < w[i]) break;
    u -= w[i];
  }
  const cell = cells[pick];
  return cell.tris[rng.int(cell.tris.length)];
}

export function buildChoices(item, rng, removeCount = 0) {
  const wrong = pickDistractors(item, rng);
  const choices = rng.shuffle([item.answer, ...wrong]);
  const answerIndex = choices.indexOf(item.answer);
  const idxs = rng.shuffle(choices.map((_, i) => i).filter((i) => i !== answerIndex));
  for (const i of idxs.slice(0, removeCount)) choices[i] = null;
  return { choices, answerIndex };
}
