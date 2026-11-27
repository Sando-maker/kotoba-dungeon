// Pure combat: every function returns new objects and never mutates its input.
import { B } from './balance.js';
import { getItem, removeWrongChoices, hookSum, hookProduct } from './items.js';

// name/emoji pools by zone tier (tier = min(2, floor(zone/2))).
export const MONSTERS = [
  [['슬라임', '🟢'], ['박쥐', '🦇'], ['쥐', '🐀'], ['버섯', '🍄']],
  [['고블린', '👺'], ['늑대', '🐺'], ['거미', '🕷️'], ['뱀', '🐍']],
  [['오거', '👹'], ['유령', '👻'], ['전갈', '🦂'], ['골렘', '🗿']],
];
export const BOSSES = [
  [['킹 슬라임', '👑'], ['버섯 대왕', '🍄']],
  [['고블린 대장', '👺'], ['대왕 거미', '🕸️']],
  [['용', '🐉'], ['마왕', '😈']],
];

export function makeEnemy(zone, floor, rng) {
  const boss = floor === B.floorsPerZone;
  const tier = Math.max(0, Math.min(2, Math.floor(zone / 2)));
  const [name, emoji] = rng.pick((boss ? BOSSES : MONSTERS)[tier]);
  const hp = B.enemyHp(zone, floor);
  return { name, emoji, hp, maxHp: hp, atk: B.enemyAtk(zone, floor), boss };
}

export function startBattle(player, enemy) {
  return { player: { ...player }, enemy: { ...enemy }, combo: 0, question: null, log: [] };
}

export function setQuestion(battle, itemId, { choices, answerIndex }) {
  return { ...battle, question: { itemId, choices: choices.slice(), answerIndex } };
}

const hooksOf = (items) => items.map(i => i.hooks).filter(Boolean);

// Character combo cap plus every comboCapAdd hook.
export const comboCapOf = (character, ownedItems = []) => character.comboCap + hookSum(ownedItems, 'comboCapAdd', {});
// Damage the enemy deals: max(0, round((atk − Σflat) × Π mul)).
export const damageTaken = (atk, ownedItems, hookCtx) =>
  Math.max(0, Math.round((atk - hookSum(ownedItems, 'damageTakenFlat', hookCtx)) * hookProduct(ownedItems, 'damageTakenMul', hookCtx)));

export function answer(battle, choiceIndex, ctx) {
  const { item, isWrongNote = false, character, ownedItems = [] } = ctx;
  const q = battle.question;
  const correct = !!q && choiceIndex !== null && choiceIndex === q.answerIndex;
  const hookCtx = { item, combo: battle.combo, player: battle.player, isWrongNote, timeout: choiceIndex === null, enemy: battle.enemy };
  const hooks = hooksOf(ownedItems);
  let player = { ...battle.player };
  let enemy = { ...battle.enemy };
  const log = battle.log.slice();
  const result = { correct, damageDealt: 0, damageTaken: 0, reflected: 0, killed: false, died: false, revived: false, expMul: 1 };
  let combo;

  if (correct) {
    const comboMul = Math.min(1 + battle.combo * character.comboBonus, comboCapOf(character, ownedItems));
    const mul = hooks.reduce((m, h) => m * (h.damageMul ? h.damageMul(hookCtx) : 1), 1);
    const noteMul = isWrongNote ? character.wrongNoteBonus : 1;
    let dmg = Math.round(player.atk * comboMul * mul * noteMul);
    if (hooks.some(h => h.instakill && h.instakill(hookCtx))) dmg = Math.max(dmg, enemy.hp);
    enemy.hp = Math.max(0, enemy.hp - dmg);
    result.damageDealt = dmg;
    result.expMul = noteMul;
    combo = battle.combo + 1;
    log.push(`정답! ${enemy.name}에게 ${dmg} 데미지 (콤보 ${combo})`);
  } else {
    combo = 0;
    const extra = hooks.reduce((s, h) => s + (((h.onWrong && h.onWrong(hookCtx)) || {}).damage || 0), 0);
    if (extra > 0) {
      enemy.hp = Math.max(0, enemy.hp - extra);
      result.damageDealt = extra;
    }
    log.push(choiceIndex === null ? '시간 초과!' : '오답!');
    if (extra > 0) log.push(`${enemy.name}에게 ${extra} 반격 데미지`);
    if (enemy.hp > 0) {
      const taken = damageTaken(enemy.atk, ownedItems, hookCtx);
      result.damageTaken = taken;
      player.hp -= taken;
      log.push(`${enemy.name}에게 ${taken} 피해를 입었다`);
      if (player.hp <= 0) {
        if (player.revivesLeft > 0) {
          player.revivesLeft -= 1;
          player.hp = Math.ceil(player.maxHp * 0.5);
          result.revived = true;
          log.push('부활했다!');
        } else {
          player.hp = 0;
          result.died = true;
          log.push('쓰러졌다...');
        }
      }
      // Reflect after the hit (and any revive); a fallen player reflects nothing.
      const back = result.died ? 0 : Math.floor(taken * hookSum(ownedItems, 'reflect', hookCtx));
      if (back > 0) {
        enemy.hp = Math.max(0, enemy.hp - back);
        result.reflected = back;
        result.damageDealt += back;
        log.push(`${enemy.name}에게 ${back} 반사 데미지`);
      }
    }
  }
  if (enemy.hp <= 0) { result.killed = true; log.push(`${enemy.name} 처치!`); }
  return { battle: { player, enemy, combo, question: null, log }, result };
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
