// Gender (♀/♂) for the five human classes: cosmetic only.
import { test, assert, assertEq } from './harness.js';
import { defaultMeta, rememberGender } from '../js/meta.js';
import { HUMAN_CLASSES, GENDERS, CHARACTER_ORDER } from '../js/characters.js';
import { newRun, startFloor, afterBattle, migrateRun } from '../js/run.js';
import { loadMeta, saveMeta, loadRun, saveRun } from '../js/save.js';
import { SPRITES, heroSpriteKey, spriteKeyForCharacter, characterEl } from '../js/sprites/index.js';
import * as select from '../js/ui/select.js';
import * as title from '../js/ui/title.js';

const KM = 'jrl.meta.v1', KR = 'jrl.run.v1';
function sandbox(fn) {
  const bm = localStorage.getItem(KM), br = localStorage.getItem(KR);
  try { return fn(); } finally {
    for (const [k, v] of [[KM, bm], [KR, br]]) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
  }
}

test('gender constants and defaults', () => {
  assertEq(HUMAN_CLASSES, ['adventurer', 'archer', 'mage', 'rogue', 'pirate']);
  assertEq(GENDERS, ['f', 'm']);
  assertEq(defaultMeta().lastGender, {});
  assertEq(newRun('archer', 0, defaultMeta(), 1).gender, 'f');
  assertEq(newRun('archer', 0, defaultMeta(), 1, 'm').gender, 'm');
  assertEq(newRun('archer', 0, defaultMeta(), 1, 'zzz').gender, 'f');
});

test('migrateRun / loadRun: missing or invalid gender becomes f, valid kept', () => sandbox(() => {
  const r = newRun('mage', 0, defaultMeta(), 1);
  const bad = { ...r }; delete bad.gender;
  assertEq(migrateRun(bad).gender, 'f');
  assertEq(migrateRun({ ...r, gender: 'x' }).gender, 'f');
  assertEq(migrateRun({ ...r, gender: 'm' }).gender, 'm');
  saveRun({ ...bad }); assertEq(loadRun().gender, 'f');
  saveRun({ ...r, gender: 'm' }); assertEq(loadRun().gender, 'm');
}));

test('meta.lastGender: remembered per human class, restored, sanitised on load', () => sandbox(() => {
  let m = rememberGender(defaultMeta(), 'rogue', 'm');
  m = rememberGender(m, 'pirate', 'f');
  assertEq(m.lastGender, { rogue: 'm', pirate: 'f' });
  assertEq(rememberGender(m, 'robot', 'm'), m, 'non-human ignored');
  assertEq(rememberGender(m, 'rogue', 'q'), m, 'invalid ignored');
  saveMeta(m); assertEq(loadMeta().lastGender, { rogue: 'm', pirate: 'f' });
  localStorage.setItem(KM, JSON.stringify({ ...defaultMeta(), lastGender: { rogue: 'x', robot: 'm', mage: 'm' } }));
  assertEq(loadMeta().lastGender, { mage: 'm' });
  localStorage.setItem(KM, JSON.stringify({ ...defaultMeta(), lastGender: 5 }));
  assertEq(loadMeta().lastGender, {});
  const old = defaultMeta(); delete old.lastGender;
  localStorage.setItem(KM, JSON.stringify(old)); assertEq(loadMeta().lastGender, {});
}));

test('heroSpriteKey: female = id, male = id_m (all five male sprites exist), fallback to female when a male sprite is missing', () => {
  for (const id of HUMAN_CLASSES) {
    assertEq(heroSpriteKey(id, 'f'), id); assertEq(heroSpriteKey(id), id);
    assertEq(spriteKeyForCharacter(id, 'f'), id);
    const male = `${id}_m`;
    assert(SPRITES[male], `${male} exists`);
    assertEq(heroSpriteKey(id, 'm'), male); assertEq(spriteKeyForCharacter(id, 'm'), male);
    assertEq(characterEl(id, { gender: 'm' }).dataset.sprite, male);
  }
  // fallback: temporarily remove one male sprite
  const saved = SPRITES.pirate_m;
  delete SPRITES.pirate_m;
  try { assertEq(heroSpriteKey('pirate', 'm'), 'pirate', 'missing male sprite falls back to female'); }
  finally { SPRITES.pirate_m = saved; }
  for (const id of ['skeleton', 'robot', 'slime_hero']) assertEq(heroSpriteKey(id, 'm'), id, 'non-humans have no male variant');
  assertEq(heroSpriteKey('nobody', 'f'), 'adventurer'); assertEq(heroSpriteKey('nobody', 'm'), 'adventurer_m', 'unknown ids fall back to 전사');
});

test('gender has no gameplay effect: same seed gives identical runs apart from gender', () => {
  for (const id of CHARACTER_ORDER) {
    const strip = (r) => { const { gender, ...rest } = r; return rest; };
    const f = newRun(id, 2, defaultMeta(), 77, 'f'), m = newRun(id, 2, defaultMeta(), 77, 'm');
    assertEq(strip(f), strip(m), `${id} newRun`);
    assertEq(strip(startFloor(f)), strip(startFloor(m)), `${id} startFloor`);
    assertEq(strip(afterBattle(startFloor(f), true)), strip(afterBattle(startFloor(m), true)), `${id} afterBattle`);
  }
});

function mountSelect(sel, meta = defaultMeta()) {
  const root = document.createElement('div');
  const calls = [];
  let keys = null;
  const actions = new Proxy({ setKeys: (fn) => { keys = fn; } }, {
    get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])),
  });
  select.render(root, { meta, sel }, actions);
  return { root, calls, press: (key) => keys({ key, code: `Key${key.toUpperCase()}` }) };
}

test('select: human cards have a ♀/♂ toggle (aria-pressed, >=48px css), non-humans none; preselected from meta', () => {
  const meta = rememberGender(defaultMeta(), 'archer', 'm');
  const { root, calls } = mountSelect({ character: 'adventurer', zone: 0 }, meta);
  const items = [...root.querySelectorAll('.char-item')];
  assertEq(items.length, CHARACTER_ORDER.length);
  for (const it of items) {
    const id = it.dataset.char, btns = it.querySelectorAll('.gender-btn');
    assertEq(btns.length, HUMAN_CLASSES.includes(id) ? 2 : 0, id);
    assert(!it.querySelector('button button'), 'no nested buttons');
  }
  const archer = root.querySelector('[data-char="archer"]');
  assertEq(archer.querySelector('[data-gender="m"]').getAttribute('aria-pressed'), 'true');
  assertEq(archer.querySelector('[data-gender="f"]').getAttribute('aria-pressed'), 'false');
  assertEq(archer.querySelector('.char-card .sprite').dataset.sprite, heroSpriteKey('archer', 'm'));
  assertEq(root.querySelector('[data-char="mage"] [data-gender="f"]').getAttribute('aria-pressed'), 'true');
  root.querySelector('[data-char="mage"] [data-gender="m"]').click();
  assertEq(calls.at(-1), ['selGender', 'mage', 'm']);
});

test('select: sel.genders overrides meta; G key toggles the selected human card, ignored for non-humans', () => {
  const m = mountSelect({ character: 'pirate', zone: 0, genders: { pirate: 'm' } });
  assertEq(m.root.querySelector('[data-char="pirate"] [data-gender="m"]').getAttribute('aria-pressed'), 'true');
  m.press('g'); assertEq(m.calls.at(-1), ['selGender', 'pirate', 'f']);
  const f = mountSelect({ character: 'rogue', zone: 0 });
  f.press('G'); assertEq(f.calls.at(-1), ['selGender', 'rogue', 'm']);
  const r = mountSelect({ character: 'robot', zone: 0 });
  r.press('g'); assertEq(r.calls.length, 0);
});

test('title: line-up uses remembered genders (female default)', () => {
  {
    const root = document.createElement('div');
    const meta = rememberGender(defaultMeta(), 'rogue', 'm');
    title.render(root, { meta, run: null }, { setKeys() {}, go() {} });
    const keys = [...root.querySelectorAll('.title-party .sprite')].map(e => e.dataset.sprite);
    assertEq(keys, ['archer', 'mage', 'adventurer', 'rogue_m', 'pirate']);
    const root2 = document.createElement('div');
    title.render(root2, { meta: defaultMeta(), run: null }, { setKeys() {}, go() {} });
    assertEq([...root2.querySelectorAll('.title-party .sprite')].map(e => e.dataset.sprite), title.TITLE_PARTY);
  }
});
