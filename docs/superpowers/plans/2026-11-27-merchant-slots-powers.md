# 상인·슬롯·권능·새 캐릭터·새 몬스터 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an in-run gold economy (drops → merchant → slot machine), equipment slots with new armor/accessories, 10 rare original "powers", 3 new characters, 8 new monsters, all with pixel art, without breaking saves or answer pacing.

**Architecture:** Pure logic stays in small JSON-serialisable modules (items/combat/run + new shop.js, slots.js, powers.js); screens stay in ui/*.js; sprites in web/js/sprites/*. Randomness always through run.rngState. Old saves migrate in save.js/run.js.

**Tech Stack:** Vanilla JS ES modules, CSS, canvas sprites. Tests: web/tests/test.html (headless Edge). No new deps.

**Spec:** `docs/superpowers/specs/2026-11-27-merchant-slots-powers-design.md` (incl. §5.8 decisions)

## Global Constraints
- No copying other works' names/designs (JoJo stand names, MapleStory monsters); all powers/monsters original (spec §2 anti-goals).
- Character id `robot` kept; display name 안드로이드.
- Static files, no external assets, no innerHTML, Korean UI.
- Answer pacing unchanged (correct 0.8 s, kill 1.1 s); reduced-motion respected.
- Pixel art: shared 16-colour palette, 1px outline, 32×32 (bosses 48×48), characters idle×2+attack×1.
- Old saves load: meta v1 unchanged shape (+defaults); old runs migrate per spec §5.8-2.
- Gold multipliers multiply. Slot RTP 85–92% (tested). Power cap 2. Legendary card chance 2.5% (boss 5%). Tool inventory cap 6. Merchant after floor 3; 3 spins per visit (+accessory).
- Slot result, spins left, payout and merchant stock saved before any animation.

## Review Focus
1. Old saved run with many weapons/abilities/tools → loads, migrates, no crash. → Task 1 test.
2. Refresh during slot animation / merchant → no reroll, payout kept once. → Task 2 test.
3. Power cap reached + jackpot/legendary card → gold fallback / normal card. → Task 3 test.
4. Active power used then screen change / answer timeout → effect consumed exactly once, no double attack. → Task 3 test.
5. 6 character cards + merchant/slot screens at 375px → no overflow, tap targets ≥48px. → Task 5 screenshots.

---

### Task 1: Equipment model, armor/accessories, gold, Android rename, migration
**Files:** Modify `web/js/items.js`, `web/js/combat.js`, `web/js/run.js`, `web/js/balance.js`, `web/js/characters.js`, `web/js/save.js`; tests in `web/tests/items.test.js`, `combat.test.js`, `run.test.js`, `save.test.js`.
**Interfaces (produces):**
- `item.kind ∈ weapon|armor|accessory|tool|ability|power`; `item.price?` via `priceOf(item, zone) -> number`.
- Run fields: `gold`, `equip: {weapon: id|null, armor: id|null, accessory: id|null}`, `abilities: id[]`, `tools: id[]` (≤6), `powers: id[]` (≤2), `powerUses: {[id]: number}`; legacy `items` migrated by `migrateRun(run) -> run`.
- `ownedItems(run) -> Item[]` (equip + abilities + powers) used for hook ctx everywhere instead of `run.items`.
- `equipItem(run, id) -> run` (replace slot), `addItem(run, id) -> run` (routes by kind; tools respect cap).
- Combat hooks added: `damageTakenFlat(ctx)`, `damageTakenMul(ctx)`, `reflect(ctx)` (fraction of taken damage dealt back); `goldMul(ctx)`, `extraSpins(ctx)`.
- `B.goldPerKill(zone, floor, boss)`; gold added in `onAnswered` on kill × Π goldMul × character.goldMul.
- `CHARACTERS.robot.name = '안드로이드'`.
- [ ] Failing tests: armor flat/mul/reflect math (min 0 damage), gold on kill incl. multiplicative stacking, equip replace, tool cap 6, migrateRun on a legacy run (3 weapons, 2 tools, 2 abilities) → first weapon equipped, others → gold 50% of price, abilities/tools kept, JSON round-trip; robot display name.
- [ ] Implement; ALL PASS; commit `feat: equipment slots, armor, gold`.

### Task 2: Merchant + slot machine logic
**Files:** Create `web/js/shop.js`, `web/js/slots.js`; modify `web/js/run.js`; tests `web/tests/shop.test.js`, `slots.test.js`.
**Interfaces:**
- `chooseReward` on floor 3 → status `merchant` with `run.merchant = {stock: id[5], sold: id[], spinsLeft}` generated via withRng (stock: 3 equipment + 2 tools, no powers, ≥1 rare with ~40% chance).
- `buy(run, id) -> run` (checks gold, applies thief discount ×0.85, routes via addItem/equipItem), `leaveMerchant(run) -> run` (→ floor 4 battle).
- `slots.js`: `SYMBOLS` (6, incl. `guardian`), `REELS` weights, `PAYOUTS`, `spin(run, betFraction) -> {run, result:{reels:[s,s,s], payout, power?}}` — deducts bet, persists result+spinsLeft+payout in the returned run (caller saves before animating); jackpot `guardian×3` → random power if powers.length<2 else gold bet×30. `expectedRtp() -> number` computed exactly from tables.
- [ ] Failing tests: stock composition & determinism, buy/insufficient gold/discount, leave → floor 4, spins limited (3 + extraSpins), bet fractions 10/25/50% (min 1), `expectedRtp()` ∈ [0.85, 0.92], seeded 100k-spin simulation within ±2% of expectedRtp, jackpot power vs fallback, refresh-safety (spin result stored in run, JSON round-trip).
- [ ] Implement; ALL PASS; commit `feat: merchant and slot machine logic`.

### Task 3: Powers
**Files:** Create `web/js/powers.js`; modify `web/js/items.js` (power entries kind `power`, rarity `legendary`), `combat.js`, `run.js`, `items.js rollRewards`; tests `web/tests/powers.test.js`.
**Interfaces:** 10 powers per spec §5.5 table with ids (snake_case English, e.g. `still_world`, `erased_seconds`, `rewind_hand`, `golden_guardian`, `thousand_fists`, `clear_sight`, `mirror_knight`, `fuse_spirit`, `fixed_fate`, `undying_oath`), `active: bool`, `usesPer: 'battle'|'run'`. `activatePower(run, id) -> run` (only during a live battle question; sets `run.battle.powerFx`), consumed by combat.answer. `rollRewards` swaps each card to a random unowned power with 2.5% (boss 5%) when powers.length<2.
- [ ] Failing tests per power (math & consumption once), cap behaviour, activation outside battle rejected, per-battle reset on startFloor, per-run uses persisted, rollRewards probability (seeded 20k rolls within tolerance).
- [ ] Implement; ALL PASS; commit `feat: powers`.

### Task 4: New characters, monsters + all new pixel art
**Files:** Modify `web/js/characters.js`, `web/js/combat.js` (MONSTERS/BOSSES tables), `web/js/sprites/*` (+ `powers.js` sprites file, `items.js`/icons file if needed), `web/js/ui/sprites.js` gallery; tests `sprites.test.js`, `combat.test.js`.
- Characters `mage` 마법사, `rogue` 도적, `archer` 궁수 per spec §5.6 (new fields: `typeMul`, `barrierPerBattle`, `goldMul`, `priceMul`, `firstWrongDodge`, `firstStrikeMul`) implemented in combat/run with tests.
- Monsters: 달팽이, 두더지, 나무 정령, 미믹 상자, 해골 기사, 하피; bosses 용암 마인, 거대 달팽이 여왕 (zones per spec §5.7).
- Sprites: 3 characters (idle×2+attack), 6 monsters, 2 bosses, 10 power guardian spirits (32×32 idle×2), 6 slot symbols (16×16 or 24×24), equipment-kind icons optional. Original designs only.
- [ ] Failing tests: character effects, new monster names resolve to sprites, sprite geometry/palette, gallery lists all.
- [ ] Implement; screenshot gallery; ALL PASS; commit `feat: new characters, monsters and art`.

### Task 5: UI — HUD gold, equipment, merchant, slots, powers, select
**Files:** Create `web/js/ui/merchant.js`, `web/js/ui/slots.js`; modify `ui/battle.js`, `ui/reward.js`, `ui/select.js`, `ui/title.js`, `ui/result.js`, `main.js`, `fx.js`, `css/style.css`, README.
- HUD shows gold; battle shows equipment chips (weapon/armor/accessory), tools, power buttons (key P) with uses; reward shows legendary cards with special border and "장착 교체" confirmation for slot items.
- Merchant screen: stock cards with price, buy, sold state, gold, "슬롯 머신" and "다음 층으로".
- Slot screen: 3 reels animation (reduced-motion: instant), bet buttons 10/25/50%, spins left, result banner, jackpot power reveal with guardian sprite.
- Power activation fx: guardian spirit appears behind the character + effect-specific short effect, within pacing rules.
- Select screen: 6 characters.
- `?debug=merchant`, `?debug=slots`, `?debug=battle&power=<id>` fixtures (no storage writes).
- [ ] Headless ALL PASS; screenshots 1280 & 375 for merchant, slots, battle with powers, select; commit `feat: merchant, slots and powers UI`.
