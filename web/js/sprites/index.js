// Sprite registry + renderer. Grids are drawn once to a canvas and cached as PNG data URLs;
// elements scale them by an integer factor with image-rendering: pixelated.
import { PALETTE, PALETTE_KEYS } from './palette.js';
import { CHARACTER_SPRITES } from './characters.js';
import { MALE_HERO_SPRITES } from './heroes_m.js';
import { MONSTER_SPRITES } from './monsters.js';
import { BOSS_SPRITES } from './bosses.js';
import { POWER_SPRITES } from './powers.js';
import { SYMBOL_SPRITES } from './symbols.js';
import { MYTHIC_MONSTER_SPRITES, MYTHIC_BOSS_SPRITES } from './mythic.js';
import { GREEK_POWER_SPRITES } from './greek.js';
import { ITEM_SPRITES } from './items.js';
import { EVOLUTION_SPRITES } from './evolutions.js';
import { HD_HERO_SPRITES } from './heroes_hd.js';
import { HD_MONSTER_SPRITES } from './monsters_hd.js';
import { HD_BOSS_SPRITES } from './bosses_hd.js';
import { h } from '../uikit.js';
import { HUMAN_CLASSES } from '../characters.js';

const ALL_POWER_SPRITES = { ...POWER_SPRITES, ...GREEK_POWER_SPRITES };
// The hand-drawn grids. HD sprites (96x96 at dens 2 for heroes, dens 3 for monsters) replace the grids of the same keys.
export const BASE_SPRITES = { ...CHARACTER_SPRITES, ...MALE_HERO_SPRITES, ...EVOLUTION_SPRITES, ...MONSTER_SPRITES, ...MYTHIC_MONSTER_SPRITES, ...BOSS_SPRITES, ...MYTHIC_BOSS_SPRITES,
  ...ALL_POWER_SPRITES, ...SYMBOL_SPRITES, ...ITEM_SPRITES };
export const SPRITES = { ...BASE_SPRITES, ...HD_HERO_SPRITES, ...HD_MONSTER_SPRITES, ...HD_BOSS_SPRITES };

// Lookup by enemy name (saved runs store name + emoji only), so old saves get sprites too.
const ENEMY_KEYS = {
  '슬라임': 'slime', '박쥐': 'bat', '쥐': 'rat', '버섯': 'mushroom',
  '고블린': 'goblin', '늑대': 'wolf', '거미': 'spider', '뱀': 'snake',
  '오거': 'ogre', '유령': 'ghost', '전갈': 'scorpion', '골렘': 'golem',
  '킹 슬라임': 'king_slime', '버섯 대왕': 'mushroom_king',
  '고블린 대장': 'goblin_chief', '대왕 거미': 'giant_spider',
  '용': 'dragon', '마왕': 'demon_lord',
  '달팽이': 'snail', '두더지': 'mole', '나무 정령': 'treant', '미믹 상자': 'mimic', '해골 기사': 'skeleton_knight', '하피': 'harpy',
  '거대 달팽이 여왕': 'snail_queen', '용암 마인': 'lava_fiend',
  '반딧불 도깨비불': 'will_o_wisp', '이끼 거북': 'moss_turtle', '젤리 문어': 'jelly_octopus', '가시 고슴도치': 'hedgehog',
  '늑대인간': 'werewolf', '오크 전사': 'orc_warrior', '사티로스': 'satyr', '가고일': 'gargoyle',
  '리치': 'lich', '키메라': 'chimera', '그림자 암살자': 'shadow_assassin', '수정 골렘': 'crystal_golem',
  '미노타우로스': 'minotaur', '사이클롭스': 'cyclops', '머리 셋 히드라': 'hydra',
};

// Female = the character id; male human classes = `${id}_m`, falling back to the female sprite while it doesn't exist.
export function heroSpriteKey(charId, gender = 'f') {
  const id = CHARACTER_SPRITES[charId] ? charId : 'adventurer';
  const male = `${id}_m`;
  return gender === 'm' && HUMAN_CLASSES.includes(id) && SPRITES[male] ? male : id;
}
export function spriteKeyForCharacter(id, gender = 'f') { return heroSpriteKey(id, gender); }
// A character's own 48×48 sprite (spriteEl opts, plus opts.gender 'f'|'m'); unknown ids fall back to 전사 (never throws).
export function characterEl(id, { gender = 'f', ...opts } = {}) { return spriteEl(heroSpriteKey(id, gender), opts); }
// Power spirit (powers.js id) -> 'power_<id>'; slot symbol (slots.js SYMBOLS) -> 'slot_<symbol>'; unknown -> null.
export function spriteKeyForPower(id) { return ALL_POWER_SPRITES[`power_${id}`] ? `power_${id}` : null; }
export function spriteKeyForSymbol(sym) { return SYMBOL_SPRITES[`slot_${sym}`] ? `slot_${sym}` : null; }
export function spriteKeyForEnemy(name) {
  const key = Object.prototype.hasOwnProperty.call(ENEMY_KEYS, name) ? ENEMY_KEYS[name] : null;
  return key && SPRITES[key] ? key : null;
}

const RGB = PALETTE.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
const cache = new Map();

export function spriteURL(key, frameName = 'idle', frameIndex = 0) {
  const id = `${key}|${frameName}|${frameIndex}`;
  if (cache.has(id)) return cache.get(id);
  const s = SPRITES[key];
  const rows = s && s.frames[frameName] && s.frames[frameName][frameIndex];
  if (!rows) throw new Error(`no sprite frame ${id}`);
  const canvas = document.createElement('canvas');
  canvas.width = s.w;
  canvas.height = s.h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(s.w, s.h);
  rows.forEach((row, y) => {
    for (let x = 0; x < s.w; x++) {
      const k = PALETTE_KEYS.indexOf(row[x]);
      if (k < 0) continue; // '.' = transparent
      const o = (y * s.w + x) * 4;
      img.data[o] = RGB[k][0]; img.data[o + 1] = RGB[k][1]; img.data[o + 2] = RGB[k][2]; img.data[o + 3] = 255;
    }
  });
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  cache.set(id, url);
  return url;
}

/** layout size of a sprite: its grid size divided by its pixel density (HD heroes: 96x96 at dens 2 -> 48x48). */
export function logicalSize(s) { const d = s.dens || 1; return { w: s.w / d, h: s.h / d }; }

// <span class="sprite is-idle"> with stacked frames; CSS alternates the two idle frames.
// Add class "is-attack" to show the attack frame (characters only). frame: 'attack' shows it statically.
export function spriteEl(key, { frame = 'idle', scale = 3, className = '', label = null } = {}) {
  const s = SPRITES[key];
  if (!s) throw new Error(`no sprite ${key}`);
  const n = Math.max(1, Math.round(scale));
  const { w, h: sh } = logicalSize(s);                 // a dens-2 sprite shows in the same box as a 48x48 one
  const img = (name, i, cls) => h('img', { class: cls, src: spriteURL(key, name, i), alt: '', draggable: 'false', width: w * n, height: sh * n });
  const kids = [img('idle', 0, 'sprite-f1')];
  if (s.frames.idle.length > 1) kids.push(img('idle', 1, 'sprite-f2'));
  if (s.frames.attack) kids.push(img('attack', 0, 'sprite-attack'));
  const mode = frame === 'attack' && s.frames.attack ? 'is-attack' : 'is-idle';
  return h('span', {
    class: `sprite ${mode} ${className}`.trim(), 'data-sprite': key,
    role: label ? 'img' : null, 'aria-label': label, 'aria-hidden': label ? null : 'true',
    // --sw/--sh let CSS pick another integer scale (e.g. ×2 on phones); a random negative
    // delay keeps sprites on one screen from blinking in lockstep.
    style: {
      width: `${w * n}px`, height: `${sh * n}px`, '--sw': String(w), '--sh': String(sh),
      '--sprite-delay': `-${(Math.random() * 1.1).toFixed(2)}s`,
    },
  }, kids);
}
