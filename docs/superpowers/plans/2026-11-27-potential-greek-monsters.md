# 무기 잠재·그리스 권능·몬스터 15종 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add weapon potentials with an awakening-stone reroll at the merchant, 10 Greek-myth powers, and 15 monsters with pixel art, keeping the endgame difficulty.

**Architecture:** Extend the existing pure modules (items/run/combat/powers/shop) with a new potential.js; UI in ui/*.js; sprites in web/js/sprites/*. Randomness via run.rngState; migrations in run.migrateRun.

**Tech Stack:** Vanilla JS modules, CSS, canvas sprites; tests web/tests/test.html (headless Edge, server :8001).

**Spec:** `docs/superpowers/specs/2026-11-27-potential-greek-monsters-design.md`

## Global Constraints
- Original names/designs only; no "큐브"/MapleStory names; Greek myth names allowed.
- Static, no innerHTML, Korean, pacing 0.8/1.1 s, reduced motion, pure logic + rng persistence, save migration, 16-colour pixel rules.
- Balance targets: adventurer zone-0 start 70% ≤~25%, 80% ~50–75%, 90% ≥~85%; characters within ±10pt.
- Awakening result saved before animation; cost escalates per visit.

## Review Focus
1. Old save with `equip.weapon` as a string id → loads, weapon kept, potential null. (Task 1)
2. Awakening reroll refresh-safety and double-tap (Task 1 logic, Task 4 UI).
3. Triple-resonance detection exact (only legendary + 3 attack% lines). (Task 1)
4. Greek powers × existing powers/characters/armor death ordering & per-battle state reset. (Task 2)
5. Balance after potentials + new powers. (Task 4)

---
### Task 1: Weapon potential + awakening stone (logic)
Files: create `web/js/potential.js`; modify `run.js`, `items.js`, `combat.js`, `shop.js`, `balance.js`, `save.js`; tests `web/tests/potential.test.js` (+ updates).
Produces: `GRADES`, `LINE_TYPES`, `rollPotential(rng, grade) -> {grade, lines}`, `awakenCost(run) -> number`, `awaken(run) -> run` (status merchant, equipped weapon required, gold check, persists `merchant.lastAwaken`, increments `merchant.awakenCount`), `potentialHooks(potential) -> hooks` merged into ownedItems-based hook ctx, `isTripleResonance(potential)`. equip.weapon becomes `{id, potential}`; all readers of equip.weapon updated; migrateRun converts string ids. New weapons 25% rare potential (rewards, merchant stock, meta start weapon).
- [ ] TDD; ALL PASS; commit `feat: weapon potentials and awakening stone`.

### Task 2: Greek powers (logic)
Files: `powers.js`, `combat.js`, `run.js`, `shop.js` (midas price), `main.js` ctx (answer time fraction for hermes); tests `powers.test.js`.
Per spec table; ids as listed; new battle state (aegisHits, petrifyTurns, burnStacks) JSON + reset per battle; hades max-HP penalty persists in run; pandora outcomes via rng with positive EV.
- [ ] TDD; ALL PASS; commit `feat: greek powers`.

### Task 3: 15 monsters + art
Files: `combat.js` tables, `sprites/*` (12 monsters 32×32, 3 bosses 48×48, 10 Greek power spirits 32×32, awakening stone icon, potential grade icons optional), gallery; tests sprites/combat.
- [ ] TDD for tables/sprite validity; gallery screenshot review; commit `feat: 15 monsters and greek spirits art`.

### Task 4: UI + balance
Files: `ui/battle.js`, `ui/reward.js`, `ui/merchant.js`, new `ui/awaken.js`, `main.js`, `fx.js`, `css/style.css`, README.
Potential display (grade colours/borders, 3 lines) on weapon chip/reward/merchant; awakening screen (save → animate → result; grade-up & triple-resonance fx; lock against double tap ≥400 ms); Greek power fx (petrify, burn badge, bolt, wave, pandora result, aegis block); debug fixtures `?debug=awaken`, `?debug=battle&power=<greek id>`; balance simulation (update scratchpad sim to include potentials & awakening & new powers) and tune numbers to targets; screenshots 1280/375 (choices above fold at 375×667).
- [ ] ALL PASS; balance table; commit(s) `feat: potential and greek power UI`, `balance: ...`.
