// Battle effects. Visual only: they add classes and short-lived child nodes to the arena
// ("stage") and remove them on a timer; they never touch game state or block input.
// Every play* returns its total duration in ms. cancelAll() undoes everything at once.
// Stage contract: [data-fx="player"] and [data-fx="enemy"] are the fighters' sprite holders.
import { SPRITES, spriteURL, spriteEl, spriteKeyForPower } from './sprites/index.js';
import { PALETTE, PALETTE_KEYS } from './sprites/palette.js';
import { h } from './uikit.js';

// ---- motion preference (override for tests / debug) ----
let forcedReduced = null;
export function setReducedMotion(v) { forcedReduced = v === null || v === undefined ? null : !!v; }
export function prefersReducedMotion() {
  if (forcedReduced !== null) return forcedReduced;
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// ---- scheduler (fake clock in tests) ----
const realClock = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };
let clock = realClock;
export function setScheduler(c) { clock = c || realClock; }

// ---- per-stage bookkeeping ----
const live = new Map(); // stage -> { timers:Set, nodes:Set, pulses:Map<el, Map<cls, rec>> }
function reg(stage) {
  let r = live.get(stage);
  if (!r) { r = { timers: new Set(), nodes: new Set(), pulses: new Map() }; live.set(stage, r); }
  return r;
}
function prune(stage) {
  const r = live.get(stage);
  if (r && !r.timers.size && !r.nodes.size && !r.pulses.size) live.delete(stage);
}
function after(stage, ms, fn) {
  const r = reg(stage);
  const id = clock.set(() => { r.timers.delete(id); fn(); prune(stage); }, ms);
  r.timers.add(id);
  return id;
}
// Append a transient node to parent for ms (optionally after a delay).
function spawn(stage, parent, node, ms, delay = 0) {
  if (!parent) return;
  const r = reg(stage);
  const add = () => {
    node.classList.add('fx-node');
    parent.append(node);
    r.nodes.add(node);
    after(stage, ms, () => { node.remove(); r.nodes.delete(node); });
  };
  if (delay > 0) after(stage, delay, add); else add();
}
// Add cls to el for ms; a repeat restarts it. `swap` is a class removed meanwhile and restored after.
function pulse(stage, el, cls, ms, { delay = 0, swap = null } = {}) {
  if (!el) return;
  if (delay > 0) { after(stage, delay, () => pulse(stage, el, cls, ms, { swap })); return; }
  const r = reg(stage);
  let byCls = r.pulses.get(el);
  if (!byCls) { byCls = new Map(); r.pulses.set(el, byCls); }
  const old = byCls.get(cls);
  if (old) { clock.clear(old.id); r.timers.delete(old.id); el.classList.remove(cls); void el.offsetWidth; }
  const rec = { swap: old ? old.swap : (swap && el.classList.contains(swap) ? swap : null) };
  if (rec.swap) el.classList.remove(rec.swap);
  el.classList.add(cls);
  rec.id = after(stage, ms, () => endPulse(r, el, cls));
  byCls.set(cls, rec);
}
function endPulse(r, el, cls) {
  const byCls = r.pulses.get(el);
  const rec = byCls && byCls.get(cls);
  if (!rec) return;
  el.classList.remove(cls);
  if (rec.swap) el.classList.add(rec.swap);
  byCls.delete(cls);
  if (!byCls.size) r.pulses.delete(el);
}

export function cancelAll(stage) {
  const stages = stage ? [stage] : [...live.keys()];
  for (const s of stages) {
    const r = live.get(s);
    if (!r) continue;
    r.timers.forEach(id => clock.clear(id));
    r.timers.clear();
    r.nodes.forEach(n => n.remove());
    r.nodes.clear();
    for (const [el, byCls] of r.pulses) for (const cls of [...byCls.keys()]) endPulse(r, el, cls);
    live.delete(s);
  }
}

// ---- helpers ----
const role = (stage, who) => stage.querySelector(`[data-fx="${who}"]`);
const spriteOf = (body) => body && body.querySelector('.sprite');
// Nodes made under reduced motion are shown still (CSS: .fx-still { animation: none }).
const node = (cls, text, still) => h('div', { class: `${cls}${still ? ' fx-still' : ''}`, 'aria-hidden': 'true' }, text);
const tier = (combo) => (combo >= 10 ? 3 : combo >= 5 ? 2 : combo >= 3 ? 1 : 0);

function damageNumber(stage, body, n, cls, ms, delay, still) {
  if (!(n > 0)) return;
  spawn(stage, body, node(`fx-dmg ${cls}`, `-${n}`, still), ms, delay);
}

// Pixel scatter: real opaque pixels of the enemy sprite fly apart and fall.
function scatter(stage, body, delay) {
  const sp = spriteOf(body);
  const s = sp && SPRITES[sp.dataset.sprite];
  if (!s) return;
  const rows = s.frames.idle[0];
  const cells = [];
  const d = s.dens || 1, lw = s.w / d, lh = s.h / d;  // HD sprites: same particle count and size as 48x48 ones
  for (let y = 0; y < s.h; y += 2 * d) for (let x = 0; x < s.w; x += 2 * d) if (rows[y][x] !== '.') cells.push([x, y, rows[y][x]]);
  const n = Math.min(36, cells.length);
  // The burst sits in the holder (not the sprite, which fades out) over the sprite's box.
  const w = sp.offsetWidth || parseFloat(sp.style.width) || lw * 3;
  const scale = Math.max(1, Math.round(w / lw));
  const burst = h('div', { class: 'fx-burst', 'aria-hidden': 'true', style: { width: `${lw * scale}px`, height: `${lh * scale}px` } });
  for (let i = 0; i < n; i++) {
    const [x, y, k] = cells[Math.floor(Math.random() * cells.length)];
    const dx = ((x / s.w - 0.5) * 120 + (Math.random() - 0.5) * 60) * (scale / 3); // spread scales with sprite size
    const up = -20 - Math.random() * 40;
    burst.append(h('i', {
      class: 'fx-px',
      style: {
        left: `${(x / s.w) * 100}%`, top: `${(y / s.h) * 100}%`, width: `${scale * 2}px`, height: `${scale * 2}px`,
        background: PALETTE[PALETTE_KEYS.indexOf(k)], '--dx': `${dx.toFixed(0)}px`, '--dy1': `${up.toFixed(0)}px`,
        '--dy2': `${(30 + Math.random() * 40).toFixed(0)}px`, 'animation-delay': `${Math.floor(Math.random() * 60)}ms`,
      },
    }));
  }
  spawn(stage, body, burst, 700, delay);
}

// ---- effects ----
export const DUR = { correct: 700, kill: 940, wrong: 720, boss: 1800, levelUp: 750, revive: 1000, evolve: 780 };

export function playCorrect(stage, { damage = 0, combo = 0, killed = false } = {}) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player'), e = role(stage, 'enemy');
  damageNumber(stage, e, damage, '', 700, 0, still);
  if (still) {
    pulse(stage, e, 'fx-flash', 120);
    return killed ? 700 : DUR.correct;
  }
  pulse(stage, spriteOf(p), 'is-attack', 280, { swap: 'is-idle' });
  pulse(stage, p, 'fx-step', 280);
  spawn(stage, e, node('fx-slash'), 300, 60);
  pulse(stage, e, 'fx-flash', 140, { delay: 80 });
  if ([3, 5, 10].includes(combo) || tier(combo) === 3) pulse(stage, stage.querySelector('.combo'), 'fx-combo-up', 500);
  if (killed) { scatter(stage, e, 220); return DUR.kill; }
  return DUR.correct;
}

export function playWrong(stage, { damage = 0, dealt = 0, killed = false } = {}) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player'), e = role(stage, 'enemy');
  damageNumber(stage, e, dealt, 'is-small', 600, 0, still);
  if (still) {
    damageNumber(stage, p, damage, 'is-hurt', 600, 0, true);
    pulse(stage, p, 'fx-hurt', 150);
    return 600;
  }
  pulse(stage, e, 'fx-lunge', 320);
  pulse(stage, p, 'fx-hurt', 220, { delay: 120 });
  pulse(stage, stage, 'shake', 300, { delay: 120 });
  damageNumber(stage, p, damage, 'is-hurt', 700, 0, false); // CSS delays it to the lunge's impact
  if (killed) { scatter(stage, e, 220); return DUR.kill; }
  return DUR.wrong;
}

export function playBossIntro(stage, name) {
  const still = prefersReducedMotion();
  spawn(stage, stage, node('fx-banner', `보스 등장! ${name}`, still), DUR.boss);
  if (!still) pulse(stage, role(stage, 'enemy'), 'fx-enter', 600);
  return DUR.boss;
}

// Re-attach the banner after a re-render during its window, for the time that is left and
// without replaying the enemy's scale-in. The CSS animation is seeked to where it would be.
export function resumeBossIntro(stage, name, remainingMs) {
  if (!(remainingMs > 0)) return 0;
  const still = prefersReducedMotion();
  const el = node('fx-banner', `보스 등장! ${name}`, still);
  el.style.animationDelay = `-${Math.max(0, DUR.boss - remainingMs)}ms`;
  spawn(stage, stage, el, remainingMs);
  return remainingMs;
}

export function playLevelUp(stage, level) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player');
  spawn(stage, p, node('fx-text fx-lvl', level ? `LEVEL UP! Lv ${level}` : 'LEVEL UP!', still), DUR.levelUp);
  if (still) { pulse(stage, p, 'fx-glow', 150); return DUR.levelUp; }
  spawn(stage, p, node('fx-pillar'), 700);
  pulse(stage, p, 'fx-glow', 500);
  return DUR.levelUp;
}

// Evolution (evolution.js, a level-up crossing Lv 6 / 12): a light burst over the hero, the new form (already
// rendered) flashes white and pops in, and a banner "<name> 진화! → <form>". Replaces playLevelUp for that answer and
// fits the 0.8 s correct-answer window. Reduced motion: still banner + a short glow. Visual only (the toast announces it).
export function playEvolve(stage, { name = '', form = '' } = {}) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player');
  spawn(stage, stage, node('fx-banner fx-evolve', `${name} 진화! → ${form}`, still), DUR.evolve);
  if (still) { pulse(stage, p, 'fx-glow', 150); return DUR.evolve; }
  spawn(stage, p, node('fx-evolve-burst'), 600);
  spawn(stage, p, node('fx-pillar'), 700);
  pulse(stage, p, 'fx-evolving', 600);
  pulse(stage, p, 'fx-glow', 300, { delay: 450 });
  return DUR.evolve;
}

// Skeleton revive: the sprite falls apart into horizontal slices, then they snap back.
export function playRevive(stage) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player');
  spawn(stage, p, node('fx-text fx-revive', '부활!', still), DUR.revive);
  if (still) { pulse(stage, p, 'fx-holy', 150); return DUR.revive; }
  const sp = spriteOf(p);
  const s = sp && SPRITES[sp.dataset.sprite];
  if (s) {
    const url = spriteURL(sp.dataset.sprite, 'idle', 0);
    const N = 4;
    const bones = h('div', { class: 'fx-bones', 'aria-hidden': 'true' });
    for (let i = 0; i < N; i++) {
      const top = (i / N) * 100, bottom = 100 - ((i + 1) / N) * 100;
      bones.append(h('i', {
        class: 'fx-bone',
        style: {
          'background-image': `url("${url}")`, 'clip-path': `inset(${top}% 0 ${bottom}% 0)`,
          '--fall': `${((N - 1 - i) / N) * 100}%`, '--rot': `${(i % 2 ? 1 : -1) * (6 + i * 5)}deg`,
          '--dx': `${(i % 2 ? 1 : -1) * (4 + i * 3)}px`, 'animation-delay': `${i * 30}ms`,
        },
      }));
    }
    spawn(stage, sp, bones, DUR.revive);
    pulse(stage, p, 'fx-reviving', DUR.revive);
  }
  pulse(stage, p, 'fx-holy', 200, { delay: 780 });
  return DUR.revive;
}

// ---- powers ----
// A guardian spirit rises behind the hero (inside the player holder, under the sprite) and fades.
function spirit(stage, p, id, ms, still) {
  const key = spriteKeyForPower(id);
  if (!key || !p) return;
  spawn(stage, p, h('div', { class: `fx-spirit${still ? ' fx-still' : ''}`, 'aria-hidden': 'true', style: { '--spirit-ms': `${ms}ms` } },
    spriteEl(key, { scale: 3 })), ms);
}

// Active power activation: spirit + name + a short effect per power. Fits inside the kill window (1.1 s).
export const POWER_DUR = 1000;
// Pandora's box outcome banner text (Korean), from run.lastPower {outcome, amount, damage, killed}.
export function pandoraText({ outcome, amount = 0, damage = 0, killed = false } = {}) {
  if (outcome === 'kill') return killed ? '💀 재앙이 적을 덮쳤다!' : `💥 재앙이 보스를 덮쳤다! −${damage}`;
  if (outcome === 'heal') return `💚 희망! 체력 전부 회복${amount > 0 ? ` (+${amount})` : ''}`;
  if (outcome === 'gold') return `💰 황금이 쏟아졌다! +${amount}`;
  if (outcome === 'curse') return amount > 0 ? `🌑 꽝… 체력 −${amount}` : '🍀 꽝! …그런데 운 좋게 무사했다!';
  return '📦 상자가 열렸다';
}
export function playPower(stage, id, { name = '', damage = 0, killed = false, outcome = null, amount = 0 } = {}) {
  const still = prefersReducedMotion();
  const p = role(stage, 'player'), e = role(stage, 'enemy');
  spirit(stage, p, id, POWER_DUR, still);
  if (name) spawn(stage, p, node('fx-text fx-power-name', name, still), POWER_DUR);
  const hitsEnemy = id === 'fixed_fate' || id === 'poseidon_wave' || (id === 'pandora_box' && outcome === 'kill');
  if (hitsEnemy) damageNumber(stage, e, damage, id === 'poseidon_wave' ? 'is-wave' : 'is-fate', 800, still ? 0 : 200, still);
  if (id === 'pandora_box') {
    spawn(stage, stage, node(`fx-banner fx-pandora is-${outcome || 'none'}`, pandoraText({ outcome, amount, damage, killed }), still), POWER_DUR);
    if (outcome === 'curse') damageNumber(stage, p, amount, 'is-hurt', 700, 0, still);
  }
  if (id === 'medusa_gaze') spawn(stage, e, node('fx-float is-stone', '석화!', still), still ? POWER_DUR : POWER_DUR - 250, still ? 0 : 250);
  if (still) {
    pulse(stage, p, 'fx-glow', 150);
    if (hitsEnemy) pulse(stage, e, 'fx-flash', 150);
    return POWER_DUR;
  }
  pulse(stage, p, 'fx-glow', 450);
  if (id === 'eternal_hush') spawn(stage, stage, node('fx-freeze'), POWER_DUR);
  else if (id === 'clear_sight') spawn(stage, stage, node('fx-sight'), 800);
  else if (id === 'void_moment') pulse(stage, p, 'fx-blink', 600, { delay: 150 });
  else if (id === 'fixed_fate' || (id === 'pandora_box' && outcome === 'kill')) {
    spawn(stage, e, node('fx-slash fx-fate'), 360, 200);
    pulse(stage, e, 'fx-flash', 160, { delay: 260 });
    if (killed) scatter(stage, e, 300);
    else pulse(stage, stage, 'shake', 300, { delay: 260 });
  } else if (id === 'poseidon_wave') {
    spawn(stage, stage, node('fx-wave'), 800, 80);
    pulse(stage, e, 'fx-flash', 160, { delay: 380 });
    if (killed) scatter(stage, e, 420);
    else pulse(stage, stage, 'shake', 300, { delay: 380 });
  } else if (id === 'medusa_gaze') {
    spawn(stage, e, node('fx-gaze'), 700, 100);
    pulse(stage, e, 'fx-petrify', 600, { delay: 150 });
  } else if (id === 'pandora_box') {
    spawn(stage, p, node('fx-box'), 800);
    if (outcome === 'curse') pulse(stage, p, 'fx-hurt', 220, { delay: 200 });
    if (outcome === 'heal') pulse(stage, p, 'fx-holy', 300, { delay: 200 });
  }
  return POWER_DUR;
}

// Extra outcomes of an answer as short floating labels (dodge, barrier, rescues, extra hits, bombs, reflect),
// stacked so they never overlap; a passive power that triggered also shows its spirit. Ends by 820 ms, so it
// fits the 0.8 s correct-answer window (and is cut by the next render otherwise, like every effect).
export const EXTRA_DUR = 820;
// opts: {fast} (hermes_wings' quick bonus applied), {maxHpBefore} (for the hades_pact max-HP drop).
export function answerExtras(res, { fast = false, maxHpBefore = null, maxHpAfter = null } = {}) {
  const out = [];
  if (res.evaded || res.dodged) out.push(['player', '회피!', 'is-guard', res.evaded ? 'void_moment' : null]);
  if (res.barrier) out.push(['player', '방벽!', 'is-guard', null]);
  if (res.aegis) out.push(['player', '방패!', 'is-guard', 'athena_aegis']);
  if (res.hades) {
    out.push(['player', '하데스의 계약!', 'is-guard', 'hades_pact']);
    if (maxHpBefore && maxHpAfter) out.push(['player', `최대 체력 ${maxHpBefore}→${maxHpAfter}`, 'is-hurt', null]);
  }
  if (res.petrified && !res.correct && !res.killed && !res.evaded) out.push(['enemy', '석화 — 공격 불가', 'is-stone', null]);
  if (fast && res.correct) out.push(['enemy', '질풍!', 'is-hit', 'hermes_wings']);
  if (res.absorbed) out.push(['enemy', `흡수 ×${res.absorbed}!`, 'is-hit', null]);
  if (res.cannon) out.push(['enemy', `💥 대포 -${res.cannon}`, 'is-hit', null]);
  if (res.bolt) out.push(['enemy', `⚡ -${res.bolt}`, 'is-bolt', 'zeus_bolt']);
  if (res.burn) out.push(['enemy', `🔥 -${res.burn}`, 'is-burn', 'prometheus_fire']);
  if (res.endured) out.push(['player', '버텼다!', 'is-guard', 'undying_oath']);
  if (res.rewound) out.push(['player', '되감기!', 'is-guard', 'rewind_hand']);
  if (res.correct && res.hits && res.hits.length > 1) out.push(['enemy', `${res.hits.length}연격!`, 'is-hit', 'eternal_hush']);
  if (res.extraHits) out.push(['enemy', `+${res.extraHits}연타!`, 'is-hit', 'thousand_fists']);
  if (res.bombDamage) out.push(['enemy', `💣 -${res.bombDamage}`, 'is-hit', 'fuse_spirit']);
  if (res.reflected) out.push(['enemy', `반사 -${res.reflected}`, 'is-hit', 'mirror_knight']);
  return out;
}
export function playAnswerExtras(stage, res, { powers = [], ...opts } = {}) {
  const list = answerExtras(res, opts);
  if (!list.length) return 0;
  const still = prefersReducedMotion();
  if (res.bolt && !still) { // the bolt strikes the enemy just after the main hit
    const e = role(stage, 'enemy');
    spawn(stage, e, node('fx-bolt'), 360, 160);
    pulse(stage, e, 'fx-flash', 120, { delay: 220 });
  }
  const n = { player: 0, enemy: 0 };
  let spirited = false;
  list.forEach(([who, text, cls, spiritId], i) => {
    const body = role(stage, who);
    const el = node(`fx-float ${cls}`, text, still);
    el.style.setProperty('--row', String(n[who]++));
    const delay = still ? 0 : Math.min(300, i * 100);
    spawn(stage, body, el, EXTRA_DUR - delay, delay);
    if (!spirited && spiritId && powers.includes(spiritId)) { spirited = true; spirit(stage, role(stage, 'player'), spiritId, EXTRA_DUR, still); }
  });
  return EXTRA_DUR;
}
