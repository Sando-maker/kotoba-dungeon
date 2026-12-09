// Pure combat: every function returns new objects and never mutates its input.
import { B } from './balance.js';
import { difficultyOf } from './difficulty.js';
import { getItem, removeWrongChoices, hookSum, hookProduct } from './items.js';
import { powerUsesLeft, ZEUS_BOLT_MUL, AEGIS_EVERY, BURN_MAX, BURN_ATK_MUL, HADES_HP_FRAC, HADES_MAXHP_MUL } from './powers.js';

// name/emoji pools by zone tier (tier = min(2, floor(zone/2))).
export const MONSTERS = [
  [['슬라임', '🟢'], ['박쥐', '🦇'], ['쥐', '🐀'], ['버섯', '🍄'], ['달팽이', '🐌'], ['두더지', '🐹'],
    ['반딧불 도깨비불', '✨'], ['이끼 거북', '🐢'], ['젤리 문어', '🐙'], ['가시 고슴도치', '🦔']],
  [['고블린', '👺'], ['늑대', '🐺'], ['거미', '🕷️'], ['뱀', '🐍'], ['나무 정령', '🌳'], ['미믹 상자', '📦'],
    ['늑대인간', '🌕'], ['오크 전사', '🪓'], ['사티로스', '🐐'], ['가고일', '🪨']],
  [['오거', '👹'], ['유령', '👻'], ['전갈', '🦂'], ['골렘', '🗿'], ['해골 기사', '💀'], ['하피', '🦅'],
    ['리치', '☠️'], ['키메라', '🦁'], ['그림자 암살자', '🥷'], ['수정 골렘', '💎']],
];
export const BOSSES = [
  [['킹 슬라임', '👑'], ['버섯 대왕', '🍄'], ['거대 달팽이 여왕', '🐌']],
  [['고블린 대장', '👺'], ['대왕 거미', '🕸️'], ['미노타우로스', '🐂'], ['사이클롭스', '👁️']],
  [['용', '🐉'], ['마왕', '😈'], ['용암 마인', '🔥'], ['머리 셋 히드라', '🐲']],
];

// difficulty (difficulty.js id; default normal = ×1): hp = round(B.enemyHp × enemyHpMul), atk = max(1, round(B.enemyAtk × enemyAtkMul)).
export function makeEnemy(zone, floor, rng, difficulty = 'normal') {
  const boss = floor === B.floorsPerZone;
  const tier = Math.max(0, Math.min(2, Math.floor(zone / 2)));
  const [name, emoji] = rng.pick((boss ? BOSSES : MONSTERS)[tier]);
  const d = difficultyOf(difficulty);
  const hp = Math.round(B.enemyHp(zone, floor) * d.enemyHpMul);
  return { name, emoji, hp, maxHp: hp, atk: Math.max(1, Math.round(B.enemyAtk(zone, floor) * d.enemyAtkMul)), boss };
}

// Power state (JSON): startHp (rewind_hand target), powerFx (pending activation effects, see powers.js),
// bombs (fuse_spirit, 0..MAX_BOMBS), aegisHits (athena_aegis: hits taken since the last block), petrifyTurns
// (medusa_gaze: answers left with a petrified enemy), burnStacks (prometheus_fire, 0..BURN_MAX).
// Character state: turns (answers so far; archer first strike when 0), absorbStacks (slime_hero 흡수, 0..absorbMax).
// The mage barrier / rogue dodge charges live on the player (barriersLeft / dodgesLeft, refilled per zone by run.js).
// Older saved battles lack some; answer() defaults them.
export function startBattle(player, enemy) {
  return { player: { ...player }, enemy: { ...enemy }, combo: 0, question: null, log: [], startHp: player.hp, powerFx: {}, bombs: 0,
    turns: 0, aegisHits: 0, petrifyTurns: 0, burnStacks: 0, absorbStacks: 0 };
}
export const MAX_BOMBS = 3;
export const BOMB_ATK_MUL = 3;
export const FIST_EVERY = 5;
export const FIST_MUL = 0.3;

export function setQuestion(battle, itemId, { choices, answerIndex }) {
  return { ...battle, question: { itemId, choices: choices.slice(), answerIndex } };
}

const hooksOf = (items) => items.map(i => i.hooks).filter(Boolean);

// Character combo cap plus every comboCapAdd hook.
export const comboCapOf = (character, ownedItems = []) => character.comboCap + hookSum(ownedItems, 'comboCapAdd', {});
// Damage the enemy deals: max(0, round((atk − Σflat) × Π mul)).
export const damageTaken = (atk, ownedItems, hookCtx) =>
  Math.max(0, Math.round((atk - hookSum(ownedItems, 'damageTakenFlat', hookCtx)) * hookProduct(ownedItems, 'damageTakenMul', hookCtx)));

// ctx: {item, isWrongNote, character, ownedItems, powerUses, answerFrac?} (powerUses = run.powerUses, for limited
// passives; answerFrac = elapsed / time limit when answered, from the UI clock, for hermes_wings — missing: no bonus).
// Order on an answer: the player's attack (main hit, eternal_hush, zeus_bolt, thousand_fists, bombs), then
// prometheus_fire (a wrong answer adds a stack first, then the enemy burns), then the enemy attack on a wrong
// answer — the enemy dies first, so a kill at any step means no enemy attack. A lethal hit is absorbed by
// undying_oath (hp 1), else a revive, else rewind_hand (hp = battle.startHp), else hades_pact (hp ceil(50%), then
// maxHp −20% for the rest of the run), else death.
// Correct answers are scaled by character.typeMul[item.type], on a battle's first question by firstStrikeMul, and by
// slime_hero's absorb (1 + absorbMul × stacks; the stacks are then cleared, result.absorbed = stacks used). A wrong /
// timeout hit that actually deals damage (> 0, after every guard) adds one absorb stack, capped at absorbMax.
// Pirate cannon (character.cannonEvery): when a correct answer's combo steps reach a multiple of cannonEvery, one flat
// extra hit of round(atk × cannonMul) right after the main hit(s), skipped if the enemy is already dead (result.cannon).
// Before the enemy attack lands: a petrified enemy (medusa_gaze) does not attack at all, then void_moment evasion,
// then athena_aegis (blocks when AEGIS_EVERY − 1 hits were taken since the last block), then the rogue's dodge
// (player.dodgesLeft), then the mage barrier (player.barriersLeft); aegis, dodge and barrier only act on a hit that
// would deal damage > 0. None of these spend each other. aegisHits counts only hits that actually land.
// On harder difficulties (battle.difficulty, set by run.startFloor) aegis/dodge/barrier block only difficulty blockMul
// of the hit; the rest lands as a normal hit (absorb, rescues, reflect; aegisHits not counted).
// petrifyTurns ticks down by one on every answer.
// result.powersUsed lists limited powers spent here (run.onAnswered adds them to run.powerUses).
// battle.powerFx is always cleared: activation effects last exactly one answer (incl. timeouts).
export function answer(battle, choiceIndex, ctx) {
  const { item, isWrongNote = false, character, ownedItems = [], powerUses = {}, answerFrac } = ctx;
  const q = battle.question;
  const correct = !!q && choiceIndex !== null && choiceIndex === q.answerIndex;
  const hookCtx = { item, combo: battle.combo, player: battle.player, isWrongNote, timeout: choiceIndex === null, enemy: battle.enemy,
    correct, answerFrac };
  const hooks = hooksOf(ownedItems);
  const owned = new Set(ownedItems.filter(i => i && i.kind === 'power').map(i => i.id));
  const ready = (id) => owned.has(id) && powerUsesLeft(id, powerUses) > 0;
  const fx = battle.powerFx || {};
  let player = { ...battle.player };
  let enemy = { ...battle.enemy };
  let bombs = Number.isInteger(battle.bombs) ? battle.bombs : 0;
  const log = battle.log.slice();
  const turns = Number.isInteger(battle.turns) ? battle.turns : 0;
  const int0 = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  let aegisHits = int0(battle.aegisHits);
  let burnStacks = Math.min(BURN_MAX, int0(battle.burnStacks));
  const petrify = int0(battle.petrifyTurns);
  const result = { correct, damageDealt: 0, damageTaken: 0, reflected: 0, killed: false, died: false, revived: false, expMul: 1,
    hits: [], extraHits: 0, bombDamage: 0, evaded: false, endured: false, rewound: false, powersUsed: [],
    firstStrike: false, dodged: false, barrier: false, healed: 0,
    bolt: 0, aegis: false, petrified: petrify > 0, burn: 0, hades: false, cannon: 0, absorbed: 0 };
  const typeMul = correct && item && character.typeMul && Number.isFinite(character.typeMul[item.type]) ? character.typeMul[item.type] : 1;
  const strikeMul = correct && turns === 0 && Number.isFinite(character.firstStrikeMul) ? character.firstStrikeMul : 1;
  result.firstStrike = strikeMul !== 1;
  const absorbMax = Number.isInteger(character.absorbMax) && character.absorbMax > 0 ? character.absorbMax : 0;
  let absorbStacks = Math.min(absorbMax, int0(battle.absorbStacks));
  const absorbMul = correct && absorbStacks > 0 ? 1 + (Number.isFinite(character.absorbMul) ? character.absorbMul : 0) * absorbStacks : 1;
  if (correct) { result.absorbed = absorbStacks; absorbStacks = 0; }
  const charMul = typeMul * strikeMul * absorbMul;
  let combo;
  const strike = (dmg) => { const d = Math.max(0, dmg); enemy.hp = Math.max(0, enemy.hp - d); result.damageDealt += d; return d; };
  // One attack at combo `c`: atk x comboMul x Π damageMul x wrong-note bonus; instakill hooks only on correct answers.
  const hitAt = (c, noteMul, allowInstakill) => {
    const hc = { ...hookCtx, combo: c };
    const comboMul = Math.min(1 + c * character.comboBonus, comboCapOf(character, ownedItems));
    const mul = hooks.reduce((m, h) => m * (h.damageMul ? h.damageMul(hc) : 1), 1);
    let dmg = Math.round(player.atk * comboMul * mul * noteMul * charMul);
    if (allowInstakill && hooks.some(h => h.instakill && h.instakill(hc))) dmg = Math.max(dmg, enemy.hp);
    return dmg;
  };

  if (correct || fx.erased) {
    // void_moment lands the attack on a wrong answer too (no wrong-note bonus, no instakill, combo kept).
    const noteMul = correct && isWrongNote ? character.wrongNoteBonus : 1;
    const first = strike(hitAt(battle.combo, noteMul, correct));
    result.hits.push(first);
    combo = correct ? battle.combo + 1 : battle.combo;
    if (correct) {
      result.expMul = noteMul;
      if (result.firstStrike) log.push('선제 사격!');
      log.push(`정답! ${enemy.name}에게 ${first} 데미지 (콤보 ${combo})`);
    } else {
      log.push(choiceIndex === null ? '시간 초과!' : '오답!');
      log.push(`공백의 순간: ${enemy.name}에게 ${first} 데미지`);
    }
    if (correct && fx.hush && enemy.hp > 0) {
      // eternal_hush: one more full turn — an independent hit at the next combo step.
      const second = strike(hitAt(combo, noteMul, true));
      result.hits.push(second);
      combo += 1;
      log.push(`영겁의 정적: ${enemy.name}에게 ${second} 추가 데미지 (콤보 ${combo})`);
    }
    const every = Number.isInteger(character.cannonEvery) && character.cannonEvery > 0 ? character.cannonEvery : 0;
    if (correct && every && Math.floor(combo / every) > Math.floor(battle.combo / every) && enemy.hp > 0) {
      result.cannon = strike(Math.round(player.atk * character.cannonMul));
      log.push(`대포 사격! ${enemy.name}에게 ${result.cannon} 데미지`);
    }
    if (correct && owned.has('zeus_bolt') && enemy.hp > 0) {
      // zeus_bolt: a flat extra strike, round(atk × ZEUS_BOLT_MUL), after the main hit(s).
      result.bolt = strike(Math.round(player.atk * ZEUS_BOLT_MUL));
      log.push(`제우스의 벼락: ${enemy.name}에게 ${result.bolt} 데미지`);
    }
    if (correct && owned.has('thousand_fists')) {
      const n = Math.floor(combo / FIST_EVERY);
      const each = Math.round(first * FIST_MUL);
      for (let i = 0; i < n && enemy.hp > 0; i++) { strike(each); result.extraHits += 1; }
      if (result.extraHits) log.push(`천 개의 주먹: ${result.extraHits}회 추가 타격 (각 ${each})`);
    }
    if (correct && bombs > 0) {
      if (owned.has('fuse_spirit') && enemy.hp > 0) {
        result.bombDamage = strike(player.atk * BOMB_ATK_MUL * bombs);
        log.push(`폭탄 ${bombs}개 폭발! ${enemy.name}에게 ${result.bombDamage} 데미지`);
      }
      bombs = 0;
    }
  } else {
    combo = 0;
    log.push(choiceIndex === null ? '시간 초과!' : '오답!');
  }

  if (owned.has('prometheus_fire')) {
    // A wrong/timeout lights one more stack first; then every stack burns, before the enemy can attack.
    if (!correct) burnStacks = Math.min(BURN_MAX, burnStacks + 1);
    if (burnStacks > 0 && enemy.hp > 0) {
      result.burn = strike(burnStacks * Math.round(player.atk * BURN_ATK_MUL));
      log.push(`화상 ${burnStacks}겹: ${enemy.name}에게 ${result.burn} 데미지`);
    }
  }

  if (!correct) {
    if (owned.has('fuse_spirit')) bombs = Math.min(MAX_BOMBS, bombs + 1);
    const extra = hooks.reduce((s, h) => s + (((h.onWrong && h.onWrong(hookCtx)) || {}).damage || 0), 0);
    if (extra > 0 && enemy.hp > 0) {
      const d = strike(extra);
      log.push(`${enemy.name}에게 ${d} 반격 데미지`);
    }
    const rawTaken = enemy.hp > 0 ? damageTaken(enemy.atk, ownedItems, hookCtx) : 0;
    if (enemy.hp > 0 && petrify > 0) {
      log.push(`돌이 된 ${enemy.name}은(는) 움직이지 못한다`);
    } else if (enemy.hp > 0 && fx.erased) {
      result.evaded = true;
      log.push(`${enemy.name}의 공격을 피했다`);
    } else if (enemy.hp > 0) {
      // Whole-hit guards (athena_aegis, then the rogue's dodge, then the mage barrier) block difficulty blockMul of
      // the hit (normal: all of it, nothing lands); on harder modes the rest still lands as a normal hit.
      let guarded = false;
      if (rawTaken > 0 && owned.has('athena_aegis') && aegisHits >= AEGIS_EVERY - 1) {
        aegisHits = 0;
        result.aegis = guarded = true;
        log.push(`아테나의 방패가 ${enemy.name}의 공격을 막았다`);
      } else if (rawTaken > 0 && player.dodgesLeft > 0) {
        player.dodgesLeft -= 1;
        result.dodged = guarded = true;
        log.push(`날렵하게 ${enemy.name}의 공격을 피했다`);
      } else if (rawTaken > 0 && player.barriersLeft > 0) {
        player.barriersLeft -= 1;
        result.barrier = guarded = true;
        log.push(`마력 방벽이 ${enemy.name}의 공격을 막았다`);
      }
      const taken = guarded ? Math.round(rawTaken * (1 - difficultyOf(battle.difficulty).blockMul)) : rawTaken;
      if (!guarded || taken > 0) {
        result.damageTaken = taken;
        player.hp -= taken;
        if (taken > 0 && absorbMax) absorbStacks = Math.min(absorbMax, absorbStacks + 1);
        if (taken > 0 && owned.has('athena_aegis') && !guarded) aegisHits += 1;
        log.push(`${enemy.name}에게 ${taken} 피해를 입었다`);
        if (player.hp < 1) {
          if (ready('undying_oath')) {
            player.hp = 1;
            result.endured = true;
            result.powersUsed.push('undying_oath');
            log.push('불사의 맹세: 체력 1로 버텼다!');
          } else if (player.revivesLeft > 0) {
            player.revivesLeft -= 1;
            player.hp = Math.ceil(player.maxHp * difficultyOf(battle.difficulty).reviveHp);
            result.revived = true;
            log.push('부활했다!');
          } else if (ready('rewind_hand')) {
            const start = Number.isFinite(battle.startHp) ? battle.startHp : player.maxHp;
            player.hp = Math.max(1, Math.min(player.maxHp, start));
            result.rewound = true;
            result.powersUsed.push('rewind_hand');
            log.push('되감는 시계바늘: 전투 시작 때로 되돌아갔다!');
          } else if (ready('hades_pact')) {
            const maxHp = Math.max(1, Math.round(player.maxHp * HADES_MAXHP_MUL));
            player.hp = Math.max(1, Math.min(maxHp, Math.ceil(player.maxHp * HADES_HP_FRAC)));
            player.maxHp = maxHp;
            result.hades = true;
            result.powersUsed.push('hades_pact');
            log.push('하데스의 계약: 되살아났다! 대신 최대 체력이 줄었다');
          } else {
            player.hp = 0;
            result.died = true;
            log.push('쓰러졌다...');
          }
        }
        // Reflect after the hit (and any rescue); a fallen player reflects nothing. Total fraction capped at 1.
        const frac = Math.min(1, hookSum(ownedItems, 'reflect', hookCtx));
        const back = result.died ? 0 : Math.floor(taken * frac + 1e-9);
        if (back > 0) {
          enemy.hp = Math.max(0, enemy.hp - back);
          result.reflected = back;
          result.damageDealt += back;
          log.push(`${enemy.name}에게 ${back} 반사 데미지`);
        }
      }
    }
  }
  if (enemy.hp <= 0) {
    result.killed = true; log.push(`${enemy.name} 처치!`);
    // healOnKill hooks (weapon potential): summed fraction of max HP, capped at max HP; a fallen player gets none.
    const frac = result.died ? 0 : hookSum(ownedItems, 'healOnKill', hookCtx);
    const heal = frac > 0 ? Math.min(Math.round(player.maxHp * frac), Math.max(0, player.maxHp - player.hp)) : 0;
    if (heal > 0) { player.hp += heal; result.healed = heal; log.push(`체력 ${heal} 회복`); }
  }
  return { battle: { ...battle, player, enemy, combo, question: null, log, powerFx: {}, bombs, turns: turns + 1,
    aegisHits, petrifyTurns: Math.max(0, petrify - 1), burnStacks, absorbStacks }, result };
}

export function useTool(battle, itemId, rng) {
  const item = getItem(itemId);
  if (!item || item.kind !== 'tool' || !item.use) return battle;
  return item.use(battle, rng);
}

export function useHint(battle, rng) {
  if (!battle.question || battle.player.hintsLeft <= 0) return battle;
  const b = removeWrongChoices(battle, 1, rng);
  return { ...b, player: { ...b.player, hintsLeft: b.player.hintsLeft - 1 } };
}
