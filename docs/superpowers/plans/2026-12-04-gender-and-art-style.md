# 성별 선택 + 화풍 업그레이드 Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.
**Spec:** `docs/superpowers/specs/2026-12-04-gender-and-art-style-design.md`
## Global Constraints
Original designs (style reference only); 48×48 chars, 32×32 monsters, 48×48 bosses; palette ≤32 (indices kept); old saves load (♀ default); gender cosmetic only; 375×667 choices above fold; no innerHTML; Korean.
### Task 1: Gender logic + select UI
run.gender, meta.lastGender, save migration, sprite key resolution `heroSpriteKey(charId, gender)`, select ♀/♂ toggles (≥48px), battle/result/title use it; temporary male sprites may fall back to female until Task 3; tests.
### Task 2: Female 5 redraw (GT-style)
### Task 3: Male 5 new (GT-style), own file sprites/heroes_m.js
### Task 4: Non-human 3 redraw (GT-style)
### Task 5: Monsters 30 redraw (GT-style)
### Task 6: Bosses 11 redraw (GT-style)
