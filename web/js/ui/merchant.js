// Merchant (run.status 'merchant'): 5 stock cards, the slot machine, then the next floor.
import { B } from '../balance.js';
import { getItem, priceOf } from '../items.js';
import { canBuy, merchantPrice } from '../shop.js';
import { SLOTS, TOOL_CAP, equipId, weaponOf } from '../run.js';
import { awakenCost, canAwaken } from '../potential.js';
import { spriteEl } from '../sprites/index.js';
import { potentialBlock, potentialLossText, gradePill } from './potential_view.js';
import { h, KIND_ICON, KIND_NAME } from '../uikit.js';

const SLOT_NAME = { weapon: '무기', armor: '방어구', accessory: '장신구' };
const REASON = {
  sold: '판매 완료',
  gold: '골드가 모자라요',
  tools: `도구 가방이 가득 찼어요 (${TOOL_CAP}/${TOOL_CAP})`,
};

export function render(root, state, actions) {
  const run = state.run;
  const m = run.merchant || { stock: [], sold: [], spinsLeft: 0 };
  const gold = run.gold || 0;
  const confirmId = state.confirmPick && state.confirmPick.screen === 'merchant' ? state.confirmPick.id : null;
  const curPot = weaponOf(run) ? weaponOf(run).potential : null;
  const discount = m.stock.some(id => getItem(id) && merchantPrice(run, id) < priceOf(getItem(id), run.zone));

  const cards = m.stock.map(getItem).filter(Boolean).map((it, i) => {
    const why = canBuy(run, it.id);
    const sold = why === 'sold';
    const price = merchantPrice(run, it.id);
    const base = priceOf(it, run.zone);
    const old = SLOTS.includes(it.kind) && equipId(run, it.kind) ? getItem(equipId(run, it.kind)) : null;
    const confirming = confirmId === it.id;
    const pot = it.kind === 'weapon' ? (m.stockPotentials || {})[it.id] || null : null;
    const loss = it.kind === 'weapon' && old ? potentialLossText(curPot) : null;
    return h('article', { class: `shop-card k-${it.kind} ${it.rarity === 'rare' ? 'is-rare' : ''} ${sold ? 'is-sold' : ''} ${confirming ? 'is-confirm' : ''} ${pot ? `has-pot g-${pot.grade}` : ''}` },
      h('div', { class: 'sc-top' },
        h('span', { class: 'sc-icon', 'aria-hidden': 'true' }, KIND_ICON[it.kind]),
        h('span', { class: 'sc-kind' }, KIND_NAME[it.kind]),
        it.rarity === 'rare' ? h('span', { class: 'tag tag-gold' }, '희귀') : null),
      h('h3', { class: 'sc-name' }, it.name),
      h('p', { class: 'sc-desc' }, it.desc),
      pot && !sold ? potentialBlock(pot, { compact: true }) : null,
      old && !sold ? h('p', { class: 'rc-swap' }, `장착 교체: 현재 ${old.name} → 새 ${it.name}`) : null,
      confirming ? h('p', { class: 'rc-confirm', role: 'status' }, old ? `${old.name} 대신 장착할까요? ${loss ? `${loss}. ` : ''}한 번 더 누르면 교체합니다.` : '한 번 더 누르면 구입합니다.') : null,
      h('div', { class: 'sc-foot' },
        sold ? h('span', { class: 'sc-sold' }, '✔ 판매 완료')
          : h('button', {
            class: `btn ${confirming ? 'btn-primary' : ''} sc-buy`, disabled: why !== null,
            onclick: () => actions.shopBuy(it.id), 'aria-label': `${it.name} ${price}골드에 ${confirming ? '교체하고 ' : ''}구입`,
          },
          h('kbd', {}, String(i + 1)),
          h('span', { class: 'sc-price' }, '💰 ', price < base ? h('s', { class: 'sc-base' }, String(base)) : null, ` ${price}`),
          h('span', {}, confirming ? '교체하고 구입' : '구입')),
        confirming ? h('button', { class: 'btn btn-ghost sc-cancel', onclick: actions.cancelPick }, '취소') : null),
      why && !sold && REASON[why] ? h('p', { class: 'rc-block' }, REASON[why]) : null);
  });

  const toast = state.shopToast;
  state.shopToast = null; // one-shot
  const equipLine = SLOTS.map(s => `${KIND_ICON[s]} ${equipId(run, s) && getItem(equipId(run, s)) ? getItem(equipId(run, s)).name : `${SLOT_NAME[s]} 없음`}`).join(' · ');
  const cost = awakenCost(run);
  const awakenWhy = canAwaken(run);
  // The awakening stone: a service (not a stock card) that rerolls the equipped weapon's potential (ui/awaken.js).
  const stone = h('section', { class: 'awaken-offer', 'aria-label': '각성석' },
    h('span', { class: 'awk-stone', 'aria-hidden': 'true' }, spriteEl('item_awaken_stone', { scale: 3 })),
    h('div', { class: 'ao-text' },
      h('div', { class: 'ao-title' }, '각성석', curPot ? gradePill(curPot, 'is-mini') : null),
      h('p', { class: 'note' }, curPot ? '장착한 무기의 잠재를 다시 뽑는다. 낮은 확률로 등급이 오른다.' : '장착한 무기에 잠재를 깨운다.'),
      awakenWhy ? h('p', { class: 'rc-block' }, awakenWhy) : null),
    h('button', { class: 'btn btn-awaken-open', disabled: awakenWhy !== null, onclick: actions.openAwaken, 'aria-label': `각성석, ${cost}골드` },
      '💎 각성석 ', h('span', { class: 'sc-price' }, `💰 ${cost}`), ' ', h('kbd', {}, 'A')));

  root.append(h('div', { class: 'screen merchant-screen' },
    h('header', { class: 'merchant-head' },
      h('div', { class: 'merchant-face', 'aria-hidden': 'true' }, '🧳'),
      h('div', { class: 'merchant-say' },
        h('h2', {}, '떠돌이 상인'),
        h('p', { class: 'note' }, discount ? '"눈치가 빠른 손님이군. 특별히 깎아 주지."' : '"던전 한복판에서 장사하는 건 나뿐일걸. 천천히 골라 봐."')),
      h('button', { class: 'btn btn-ghost btn-small hud-leave', onclick: actions.leaveToTitle, title: '타이틀로 (자동 저장됨)', 'aria-label': '나가기 (자동 저장됨)' }, '⏸', h('span', { class: 'hide-sm' }, ' 나가기'))),
    h('div', { class: 'gold-banner' },
      h('span', {}, '보유 골드'),
      h('strong', { 'aria-live': 'polite' }, `💰 ${gold}`)),
    toast ? h('p', { class: 'shop-toast', role: 'status' }, toast) : null,
    h('section', { 'aria-label': '상품' }, h('div', { class: 'shop-grid' }, cards)),
    stone,
    h('div', { class: 'merchant-equip' },
      h('p', { class: 'note' }, `현재 장비: ${equipLine} · ${KIND_ICON.tool} 도구 ${(run.tools || []).length}/${TOOL_CAP}`),
      curPot ? potentialBlock(curPot, { compact: true, label: `${KIND_ICON.weapon} 무기 잠재` }) : null),
    h('div', { class: 'row row-2 sticky-cta merchant-cta' },
      h('button', { class: 'btn btn-big btn-slots', onclick: actions.openSlots },
        h('span', { class: 'btn-main' }, '🎰 슬롯 머신'),
        h('span', { class: 'btn-sub' }, `남은 ${m.spinsLeft}회 `, h('kbd', {}, 'S'))),
      h('button', { class: 'btn btn-primary btn-big', onclick: actions.leaveShop },
        h('span', { class: 'btn-main' }, '다음 층으로 →'),
        h('span', { class: 'btn-sub' }, `${B.merchantFloor + 1}층`)))));

  actions.setKeys((e) => {
    const n = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
    if (n) { const id = m.stock[Number(n[1]) - 1]; if (id && canBuy(run, id) === null) actions.shopBuy(id); return true; }
    if (e.code === 'KeyS') { actions.openSlots(); return true; }
    if (e.code === 'KeyA') { if (canAwaken(run) === null) actions.openAwaken(); return true; }
    if (e.key === 'Escape' && confirmId) { actions.cancelPick(); return true; }
    return false;
  });
}
