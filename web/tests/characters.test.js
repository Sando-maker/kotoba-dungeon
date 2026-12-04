// 8-character roster: order, 전사 rename, pirate (gold, extra spin, cannon), slime_hero (atkMul/hpMul, absorb).
import { test, assert, assertEq } from './harness.js';
import { B } from '../js/balance.js';
import { CHARACTERS, CHARACTER_ORDER } from '../js/characters.js';
import { getItem } from '../js/items.js';
import { startBattle, setQuestion, answer } from '../js/combat.js';
import { newRun, startFloor, gainExp, onAnswered, afterBattle, chooseReward, addItem, baseAtkAt } from '../js/run.js';
import { defaultMeta, buyUnlock, META_UNLOCKS } from '../js/meta.js';
import { saveRun, loadRun } from '../js/save.js';
import { h, CHAR_EMOJI } from '../js/uikit.js';
import { characterEl } from '../js/sprites/index.js';
import { answerExtras } from '../js/fx.js';
import * as selectScreen from '../js/ui/select.js';

const meta = () => defaultMeta();
const mkPlayer = (o = {}) => ({ hp: 100, maxHp: 100, atk: 10, revivesLeft: 0, hintsLeft: 0, ...o });
const mkEnemy = (o = {}) => ({ name: '슬라임', emoji: '🟢', hp: 1000, maxHp: 1000, atk: 7, boss: false, ...o });
const q = { id: 'q1', type: 'reading', answer: 'A' };
const withQ = (b) => setQuestion(b, 'q1', { choices: ['A', 'B', 'C', 'D'], answerIndex: 0 });
const fresh = (p, e, extra = {}) => withQ({ ...startBattle(mkPlayer(p), mkEnemy(e)), ...extra });
const ctxOf = (id, o = {}) => ({ item: q, isWrongNote: false, character: CHARACTERS[id], ownedItems: [], powerUses: {}, ...o });
const hk = (hooks) => ({ id: 'hk', kind: 'ability', hooks });

const ORDER = ['adventurer', 'archer', 'mage', 'rogue', 'pirate', 'skeleton', 'robot', 'slime_hero'];

// ---------- roster ----------
test('roster: 8 characters in the select order; adventurer is shown as 전사', () => {
  assertEq(Object.keys(CHARACTERS), ORDER);
  assertEq(CHARACTER_ORDER, ORDER);
  assertEq(ORDER.map(id => CHARACTERS[id].name), ['전사', '궁수', '마법사', '도적', '해적', '스켈레톤', '안드로이드', '슬라임']);
  for (const id of ORDER) { assertEq(CHARACTERS[id].id, id); assert(CHARACTERS[id].desc, `${id} desc`); }
  assert(CHARACTERS.adventurer.desc.includes('전사'), 'warrior desc');
});
test('roster: 전사 keeps the old adventurer stats; new fields default to neutral', () => {
  const a = CHARACTERS.adventurer;
  assertEq([a.hpMul, a.timeMul, a.hintsPerFloor, a.revives, a.comboBonus, a.comboCap, a.wrongNoteBonus], [1, 1, 1, 0, B.comboBonus, B.comboCap, 1]);
  for (const id of ORDER.filter(i => i !== 'slime_hero')) assertEq(CHARACTERS[id].atkMul, 1, id);
  for (const id of ORDER.filter(i => i !== 'pirate')) assertEq([CHARACTERS[id].extraSpins, CHARACTERS[id].cannonEvery], [0, 0], id);
  for (const id of ORDER.filter(i => i !== 'slime_hero')) assertEq(CHARACTERS[id].absorbMax, 0, id);
});
test('roster: pirate and slime_hero numbers', () => {
  const p = CHARACTERS.pirate, s = CHARACTERS.slime_hero;
  assertEq([p.hpMul, p.goldMul, p.extraSpins, p.cannonEvery, p.cannonMul], [1.1, 1.3, 1, 5, 0.5]); // hpMul 1.1: balance
  assertEq([s.hpMul, s.atkMul, s.absorbMax, s.absorbMul], [1.25, 0.75, 3, 0.2]); // tuned from the spec's 1.4 / 0.8; hpMul 1.3→1.25 offsets evolution
  assertEq(CHARACTERS.robot.hpMul, 0.9, 'robot hpMul 1→0.9 offsets evolution (balance sim)');
});

// ---------- pirate ----------
test('pirate cannon: a correct answer that brings combo to a multiple of 5 adds round(atk x 0.5)', () => {
  const ctx = ctxOf('pirate');
  const r = answer(fresh({}, {}, { combo: 4 }), 0, ctx);
  assertEq(r.battle.combo, 5);
  assertEq(r.result.cannon, 5);
  assertEq(r.result.damageDealt, 14 + 5, 'main hit at combo 4 (x1.4) + cannon');
  assertEq(r.battle.enemy.hp, 1000 - 19);
  assertEq(answer(fresh({}, {}, { combo: 9 }), 0, ctx).result.cannon, 5, 'combo 10');
  assertEq(answer(fresh({ atk: 13 }, {}, { combo: 14 }), 0, ctx).result.cannon, 7, 'round(6.5)');
  for (const c of [0, 1, 3, 5, 6, 8]) assertEq(answer(fresh({}, {}, { combo: c }), 0, ctx).result.cannon, 0, `combo ${c}->${c + 1}`);
});
test('pirate cannon: never on a wrong/timeout answer (also not on a void_moment hit), never for others', () => {
  const ctx = ctxOf('pirate');
  assertEq(answer(fresh({}, {}, { combo: 4 }), 1, ctx).result.cannon, 0);
  assertEq(answer(fresh({}, {}, { combo: 4 }), null, ctx).result.cannon, 0);
  assertEq(answer(fresh({}, {}, { combo: 4, powerFx: { erased: true } }), 1, ctx).result.cannon, 0);
  for (const id of ORDER.filter(i => i !== 'pirate')) assertEq(answer(fresh({}, {}, { combo: 4 }), 0, ctxOf(id)).result.cannon, 0, id);
});
test('pirate cannon: skipped when the main hit already killed the enemy', () => {
  const r = answer(fresh({}, { hp: 10 }, { combo: 4 }), 0, ctxOf('pirate'));
  assertEq(r.result.killed, true); assertEq(r.result.cannon, 0); assertEq(r.result.damageDealt, 14);
  // A cannon can finish the enemy off.
  const k = answer(fresh({}, { hp: 16 }, { combo: 4 }), 0, ctxOf('pirate'));
  assertEq(k.result.cannon, 5); assertEq(k.result.killed, true); assertEq(k.battle.enemy.hp, 0);
});
test('pirate cannon: eternal_hush passing a multiple of 5 fires once', () => {
  const own = [getItem('eternal_hush')].filter(Boolean);
  const r = answer(fresh({}, {}, { combo: 3, powerFx: { hush: true } }), 0, ctxOf('pirate', { ownedItems: own }));
  assertEq(r.battle.combo, 5); assertEq(r.result.cannon, 5);
});
test('pirate: gold x1.3 and one extra merchant spin per visit (stacks with gambler_dice)', () => {
  const r = startFloor(newRun('pirate', 1, meta(), 1));
  const win = { battle: r.battle, result: { correct: true, killed: true, died: false, expMul: 1 } };
  assertEq(onAnswered(r, win, { id: 'q' }).gold, Math.round(B.goldPerKill(1, 1, false) * 1.3));
  const toMerchant = (id, extra = (x) => x) => {
    const won = afterBattle(startFloor(extra({ ...newRun(id, 0, meta(), 3), floor: B.merchantFloor })), true);
    return chooseReward(won, null);
  };
  assertEq(toMerchant('adventurer').merchant.spinsLeft, B.merchantSpins);
  const m = toMerchant('pirate');
  assertEq(m.status, 'merchant'); assertEq(m.merchant.spinsLeft, B.merchantSpins + 1);
  assertEq(toMerchant('pirate', (x) => addItem(x, 'gambler_dice')).merchant.spinsLeft, B.merchantSpins + 2);
});

// ---------- slime_hero ----------
test('slime_hero: max HP x hpMul and atk x atkMul at start (meta atk added unscaled)', () => {
  const { hpMul, atkMul } = CHARACTERS.slime_hero;
  const s = newRun('slime_hero', 0, meta(), 1), a = newRun('adventurer', 0, meta(), 1);
  assertEq(s.player.maxHp, Math.round(a.player.maxHp * hpMul)); assertEq(s.player.hp, s.player.maxHp);
  assertEq(s.player.atk, Math.round(10 * atkMul));
  assert(s.player.atk < a.player.atk && s.player.maxHp > a.player.maxHp);
  const z5 = newRun('slime_hero', 5, meta(), 1);
  assertEq([z5.player.maxHp, z5.player.atk], [Math.round(105 * hpMul), Math.round(40 * atkMul)]);
  let m = { ...meta(), points: 1000 };
  for (const u of META_UNLOCKS) m = buyUnlock(m, u.id);
  const atkB = META_UNLOCKS.reduce((t, u) => t + (u.effect.atk || 0), 0);
  assertEq(newRun('slime_hero', 0, m, 1).player.atk, Math.round(10 * atkMul) + atkB);
});
test('slime_hero: level-ups keep atk at round(base x atkMul); others still gain atkPerLevel', () => {
  let s = newRun('slime_hero', 0, meta(), 1);
  let a = newRun('adventurer', 0, meta(), 1);
  for (let i = 0; i < 6; i++) {
    s = gainExp(s, B.expToNext(s.level)); a = gainExp(a, B.expToNext(a.level));
    assertEq(s.player.atk, Math.round((B.baseAtk + (s.level - 1) * B.atkPerLevel) * CHARACTERS.slime_hero.atkMul), `slime lv ${s.level}`);
    assertEq(a.player.atk, B.baseAtk + (a.level - 1) * B.atkPerLevel, `adv lv ${a.level}`);
  }
  assertEq(s.level, 7);
  // The meta atk offset survives level-ups; mid-battle level-ups update the battle player too.
  const b = startFloor(newRun('slime_hero', 0, meta(), 1));
  const up = gainExp({ ...b, battle: { ...b.battle, player: { ...b.battle.player, atk: 13 } } }, B.expToNext(1));
  const d = baseAtkAt(2, CHARACTERS.slime_hero) - baseAtkAt(1, CHARACTERS.slime_hero);
  assertEq(up.battle.player.atk, 13 + d); assertEq(up.player.atk, 13 + d);
});
test('slime absorb: each wrong/timeout that deals damage adds a stack (max 3); others never stack', () => {
  const ctx = ctxOf('slime_hero');
  let b = fresh();
  assertEq(b.absorbStacks, 0);
  const seen = [];
  for (let i = 0; i < 5; i++) {
    const r = answer(b, i % 2 ? null : 1, ctx);
    assertEq(r.result.damageTaken, 7);
    seen.push(r.battle.absorbStacks);
    b = withQ(r.battle);
  }
  assertEq(seen, [1, 2, 3, 3, 3]);
  assertEq(answer(fresh(), 1, ctxOf('adventurer')).battle.absorbStacks, 0);
  assertEq(answer(fresh(), 1, ctxOf('skeleton')).battle.absorbStacks, 0);
});
test('slime absorb: no stack when no damage is actually taken (dodge, barrier, 0 damage, petrify, void, enemy dead)', () => {
  const ctx = ctxOf('slime_hero');
  assertEq(answer(fresh({ dodgesLeft: 1 }), 1, ctx).battle.absorbStacks, 0, 'dodge');
  assertEq(answer(fresh({ barriersLeft: 1 }), 1, ctx).battle.absorbStacks, 0, 'barrier');
  assertEq(answer(fresh({}, { atk: 3 }), 1, ctxOf('slime_hero', { ownedItems: [hk({ damageTakenFlat: () => 4 })] })).battle.absorbStacks, 0, '0 damage');
  assertEq(answer(fresh({}, {}, { petrifyTurns: 2 }), 1, ctx).battle.absorbStacks, 0, 'petrified');
  assertEq(answer(fresh({}, {}, { powerFx: { erased: true } }), 1, ctx).battle.absorbStacks, 0, 'void_moment');
  assertEq(answer(fresh({}, { hp: 3 }), 1, ctxOf('slime_hero', { ownedItems: [hk({ onWrong: () => ({ damage: 5 }) })] })).battle.absorbStacks, 0, 'enemy died first');
  // A hit that triggers a rescue still counts (damage was taken).
  const rv = answer(fresh({ hp: 3, revivesLeft: 1 }), 1, ctx);
  assertEq(rv.result.revived, true); assertEq(rv.battle.absorbStacks, 1);
});
test('slime absorb: the next correct answer deals x(1 + 0.2 x stacks), then stacks reset', () => {
  const ctx = ctxOf('slime_hero');
  for (const [n, dmg] of [[0, 10], [1, 12], [2, 14], [3, 16]]) {
    const r = answer(fresh({}, {}, { absorbStacks: n }), 0, ctx);
    assertEq(r.result.damageDealt, dmg, `stacks ${n}`);
    assertEq(r.result.absorbed, n);
    assertEq(r.battle.absorbStacks, 0);
  }
  const c = answer(fresh({}, {}, { absorbStacks: 2, combo: 2 }), 0, ctx);
  assertEq(c.result.damageDealt, Math.round(10 * 1.2 * 1.4), 'stacks with combo');
  // Corrupt saved stacks are capped; a wrong answer keeps (and adds to) them; a void_moment hit does not consume them.
  assertEq(answer(fresh({}, {}, { absorbStacks: 9 }), 0, ctx).result.damageDealt, 16);
  assertEq(answer(fresh({}, {}, { absorbStacks: 2 }), 1, ctx).battle.absorbStacks, 3);
  const er = answer(fresh({}, {}, { absorbStacks: 2, powerFx: { erased: true } }), 1, ctx);
  assertEq(er.result.damageDealt, 10); assertEq(er.result.absorbed, 0); assertEq(er.battle.absorbStacks, 2);
  // Another character with stray stacks gets nothing.
  assertEq(answer(fresh({}, {}, { absorbStacks: 3 }), 0, ctxOf('adventurer')).result.damageDealt, 10);
});
test('slime absorb: battle-scoped (a new battle starts at 0), JSON-safe, old battles without the field work', () => {
  const ctx = ctxOf('slime_hero');
  const r = answer(fresh(), 1, ctx);
  const saved = JSON.parse(JSON.stringify(r.battle));
  assertEq(saved.absorbStacks, 1);
  assertEq(answer(withQ(saved), 0, ctx).result.damageDealt, 12);
  assertEq(startBattle(r.battle.player, mkEnemy()).absorbStacks, 0);
  const old = fresh(); delete old.absorbStacks;
  const o = answer(old, 0, ctx);
  assertEq(o.result.damageDealt, 10); assertEq(o.battle.absorbStacks, 0);
  const run = startFloor(newRun('slime_hero', 0, meta(), 1));
  assertEq(run.battle.absorbStacks, 0);
});
test('new character effects are pure (frozen input)', () => {
  const freeze = (o) => { Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) freeze(v); return o; };
  for (const id of ['pirate', 'slime_hero']) {
    const b = freeze(fresh({}, {}, { combo: 4, absorbStacks: 2 }));
    answer(b, 0, ctxOf(id)); answer(b, 1, ctxOf(id));
  }
});

// ---------- saves ----------
const KR = 'jrl.run.v1';
function sandbox(fn) {
  const br = localStorage.getItem(KR);
  try { return fn(); } finally { if (br === null) localStorage.removeItem(KR); else localStorage.setItem(KR, br); }
}
test('saves: new characters reload; an old adventurer save (no absorbStacks) still loads', () => sandbox(() => {
  for (const id of ['pirate', 'slime_hero']) {
    const r = startFloor(newRun(id, 0, meta(), 7));
    saveRun(r);
    const l = loadRun();
    assert(l, id); assertEq(l.character, id); assertEq(l.player, r.player); assertEq(l.battle.absorbStacks, 0);
  }
  const old = startFloor(newRun('adventurer', 0, meta(), 7));
  delete old.battle.absorbStacks;
  saveRun(old);
  const l = loadRun();
  assert(l, 'old save'); assertEq(l.character, 'adventurer'); assertEq(CHARACTERS[l.character].name, '전사');
}));

// ---------- UI ----------
test('select screen: 8 cards in order, keys 1-8 pick them, 9 does nothing', () => {
  let keys = null;
  const picked = [];
  const root = h('div');
  selectScreen.render(root, { meta: { ...defaultMeta(), placementDone: true }, sel: { character: 'pirate', zone: 0 } },
    { setKeys: (f) => { keys = f; }, selChar: (id) => picked.push(id), go() {}, startRun() {} });
  const cards = [...root.querySelectorAll('.char-card')];
  assertEq(cards.length, 8);
  assertEq(cards.map(c => c.querySelector('.char-name').textContent.replace(/^\d\s*/, '')), ORDER.map(id => CHARACTERS[id].name));
  cards.forEach((c, i) => assertEq(c.querySelector('.sprite').dataset.sprite, ORDER[i], 'each card shows its own sprite'));
  assertEq(cards.filter(c => c.getAttribute('aria-checked') === 'true').length, 1);
  assert(cards[4].classList.contains('is-on'), 'pirate selected');
  for (let i = 1; i <= 9; i++) keys({ code: `Digit${i}`, key: String(i) });
  assertEq(picked, ORDER);
  assert(root.querySelector('.sticky-cta').textContent.includes('해적'));
});
test('characterEl: every character renders its own 48x48 sprite (no emoji fallback); unknown ids fall back to 전사', () => {
  for (const id of ORDER) {
    assert(CHAR_EMOJI[id], `emoji ${id}`); // still used in text labels
    const el = characterEl(id, { scale: 2 });
    assert(el.classList.contains('sprite'), id);
    assertEq(el.dataset.sprite, id);
    assertEq(el.style.width, '96px', id);
  }
  assertEq(CHAR_EMOJI.pirate, '⚓'); assertEq(CHAR_EMOJI.slime_hero, '🟢');
  assertEq(characterEl('nobody', {}).dataset.sprite, 'adventurer', 'unknown id');
});
test('fx: cannon and absorb show floating labels', () => {
  const labels = answerExtras({ correct: true, cannon: 5, absorbed: 2, hits: [10] }).map(x => x[1]).join('|');
  assert(labels.includes('대포') && labels.includes('5'), labels);
  assert(labels.includes('흡수'), labels);
  assertEq(answerExtras({ correct: true, cannon: 0, absorbed: 0, hits: [10] }).length, 0);
});
