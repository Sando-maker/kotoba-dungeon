# 캐릭터 8인 + 도트 업그레이드 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Goal:** 8-character roster (warrior rename, pirate, slime), 48×48 high-quality character sprites, polished monster/boss sprites, balance kept.
**Architecture:** characters.js + combat/run hooks for new abilities; sprites with an extended palette (≤32 colours); UI scaling for 48×48 characters.
**Spec:** `docs/superpowers/specs/2026-12-03-character-art-refresh-design.md`

## Global Constraints
- Original designs; the user's reference image is a quality/style reference only — never copy its characters, outfits or colour schemes.
- id `adventurer` kept (display 전사); new ids `pirate`, `slime_hero`; old saves load.
- Static, no innerHTML, Korean, pacing, reduced motion, 375×667 choices above fold.
- Balance targets unchanged; characters ±10pt.

### Task 1: Roster logic + balance
characters.js (order, 전사 rename, pirate, slime_hero), combat/run hooks (cannon every 5th combo, absorb stacks), slot extra spin for pirate, select screen 8 cards (4×2 / 2 cols), tests, simulator update + balance table.
### Task 2: Character art 48×48
Palette extension (≤32), 8 characters (idle×2 + attack), sprite renderer/UI scaling (battle, select, title, result), gallery, tests (geometry/palette/outline), screenshots incl. 375×667.
### Task 3: Monster polish (30 normal monsters, 32×32)
Refine shading/detail/silhouettes using the extended palette, identity preserved; tests; gallery screenshots before/after.
### Task 4: Boss polish (11 bosses, 48×48)
Same as Task 3 for bosses.
