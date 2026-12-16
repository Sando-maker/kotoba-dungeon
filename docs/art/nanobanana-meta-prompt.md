# 나노바나나 3용 캐릭터 도트 메타 프롬프트

코토바 던전의 플레이어 캐릭터 21장(사람 직업 5종 × 남녀, 스켈레톤·슬라임·안드로이드 × 진화 3단계)을
나노바나나 3로 새로 그리기 위한 프롬프트 모음입니다.

## 쓰는 법 (순서)

1. **스타일 기준 1장 먼저**: 아래 [A] 공통 스타일 + [B]의 `전사 ♀` 블록을 붙여 넣고 생성합니다.
   마음에 들 때까지 다시 뽑고, 고른 이미지를 **기준 이미지**로 저장합니다.
2. **나머지 캐릭터**: 매번 기준 이미지를 첨부하고 [A] + 해당 캐릭터 블록을 넣습니다.
   첫 줄에 `Match the art style, proportions, outline and shading of the attached reference exactly.`를 붙입니다.
3. **진화형**: 1단계 결과를 첨부하고 2·3단계 블록을 넣습니다 (같은 캐릭터가 자란 모습이 되도록).
4. **받은 이미지를 저(Claude)에게 주세요**: 48×48로 줄이고, 게임의 32색 팔레트에 맞추고, 외곽선·투명 배경을
   정리해서 게임 데이터(문자 격자)로 바꿉니다. 이 단계가 꼭 필요합니다 — 이미지 모델은 "48×48 도트"라고 해도
   실제로는 픽셀 크기가 들쭉날쭉한 큰 이미지를 주기 때문입니다.

## 게임 쪽 규칙 (프롬프트가 지키게 할 것)

| 항목 | 값 |
|---|---|
| 크기 | 칸당 48×48 픽셀, 2~2.5등신 치비 |
| 프레임 | 대기 1, 대기 2(숨쉬기: 몸 1px 위아래, 머리카락·천 살짝 흔들림), 공격 1 — 가로로 3칸 |
| 방향 | 3/4 시점, **오른쪽**을 봄 (적이 오른쪽에 있음) |
| 빛 | 왼쪽 위에서, 그림자 2~3단계 |
| 외곽선 | 1px 어두운 보라검정(#140c1c), 안쪽 선은 색에 맞춘 어두운 톤 |
| 바닥 | 발밑에 납작한 타원 그림자 |
| 배경 | 순수 마젠타 #FF00FF 단색 (나중에 투명으로 뺌) |
| 색 | 아래 32색 팔레트 안에서만 |

---

## [A] 공통 스타일 블록 (매번 그대로 붙여 넣기)

```
Pixel art sprite sheet for an original fantasy roguelike game.
Layout: ONE character, shown in exactly 3 frames side by side in a single row, each frame a 48x48-pixel cell,
equal spacing, nothing else in the image. Frame 1: idle. Frame 2: idle breathing (body 1 pixel lower, hair and
cloth swayed slightly). Frame 3: attack pose (described below), with a short smear arc or effect.
Style: crisp hand-placed pixel art, chibi proportions (2 to 2.5 heads tall), cute but readable, big expressive
eyes with a 2-tone iris and one or two white shine pixels, 3/4 view facing RIGHT.
Every pixel the same size, aligned to a strict 48x48 grid per frame; no anti-aliasing, no blur, no gradients,
no dithering noise, no sub-pixel detail, no text, no UI, no border, no frame numbers.
Outline: closed 1-pixel dark outline in #140c1c around the whole silhouette; inner lines in a darker tone of the
local colour (selective outline). Light from the TOP-LEFT: each material uses 3 tones (shadow, base, highlight),
hair gets a broken shine band. A small flat oval contact shadow under the feet in #140c1c.
Palette: use ONLY these colours: #140c1c #2b2238 #544463 #8f7fa3 #efe6d6 #4a2b26 #8b5236 #d99a66 #f07c2e
#ffd56b #8e2433 #e0475a #2b6a3c #62c45a #2f5aa8 #7fd6ff #f9dcc4 #eeb594 #f2899b #1c2650 #5b8fe0 #4b2a7a
#8a55c9 #c9a2f0 #123a40 #23817a #5cc9b4 #ffffff #dfe4ee #97a1b8 #4d566e #b4ef80.
Background: solid flat magenta #FF00FF everywhere outside the character (no shadow on it, no texture).
Originality: an original design. Do not imitate any existing game, anime or franchise character, logo or
outfit (no Zelda/Link, Pokemon, Mario, Undertale, MapleStory, JoJo, Final Fantasy, Dragon Quest look-alikes).
Character:
```

그 바로 뒤에 [B]의 캐릭터 블록 하나를 이어 붙입니다.

---

## [B] 캐릭터 블록

### 사람 직업 — 여자

**전사 ♀**
```
A young female warrior. Red side ponytail tied with a blue ribbon, swept bangs, round blue eyes, confident smirk.
Steel breastplate, navy pleated skirt, round shield with a gold star emblem, short sword.
Attack: lunging forward with the sword thrust, white smear arc.
```

**궁수 ♀**
```
A young female archer. Rounded teal hood with a red feather, chestnut bangs and a side braid, calm half-lidded
green eyes, light freckles. Tan leather jerkin and bracers, quiver on the back, wooden longbow.
Attack: full draw of the longbow, arrow nocked, one eye closed in an aiming wink.
```

**마법사 ♀**
```
A young female mage. Long violet hime-cut hair, big droopy amber eyes. Blue witch hat with a floppy tip and a gold
star buckle, blue robe. Staff topped with a crescent moon holding a glowing crystal.
Attack: staff raised, spell burst of cyan and white sparks, eyes closed happily.
```

**도적 ♀**
```
A young female rogue. Peaked violet cowl, silver swoop bangs hiding one eye, the visible eye sharp red, small fang
in a smirk. Crimson scarf trailing behind, dark fitted clothes, two daggers.
Attack: dashing forward, both daggers crossing in an X slash with two smear arcs.
```

**해적 ♀**
```
A young female pirate. Teal wavy hair, red bandana with white polka dots, big violet eyes, toothy grin, a small
plaster on the cheek. Navy long coat with gold trim, white shirt, boots, cutlass.
Attack: big horizontal cutlass swing with a wide smear arc.
```

### 사람 직업 — 남자

**전사 ♂**
```
A young male warrior. Chestnut short spiky hair with a red headband. Steel breastplate with one big gold-rimmed
pauldron, red tabard, red heater shield, broadsword held low.
Attack: overhead slash, sword brought down with a vertical smear arc.
```

**궁수 ♂**
```
A young male archer. Ginger tousled hair, burgundy scarf, slate-blue jacket over a leather jerkin, quiver,
wooden longbow. (No green tunic, no pointed cap.)
Attack: full draw of the longbow, arrow nocked, focused eyes.
```

**마법사 ♂**
```
A young male mage. Silver side-parted hair, round gold glasses. Deep navy mage coat with a gold-trimmed capelet,
a red grimoire at the hip, staff topped with a sun ring.
Attack: staff forward, spell burst, the red grimoire floating open beside him.
```

**도적 ♂**
```
A young male rogue. Charcoal hood with teal trim, messy dark hair, teal cloth face mask over the nose and mouth,
gold eyes. Dark fitted clothes, two daggers.
Attack: lunging thrust with one dagger, the other held back, speed lines.
```

**해적 ♂**
```
A male pirate captain. Black tricorne hat with gold braid, cropped black hair with a short tied tail, heavy brows,
square stubbled jaw, small scar under one eye. Maroon captain coat, flintlock pistol, sheathed cutlass at the hip.
Attack: firing the flintlock, small orange muzzle flash and smoke puff.
```

### 스켈레톤 (Lv 1 → 6 → 12)

**스켈레톤 1단계 — 해골 전사**
```
A small cute skeleton warrior (hero, not a monster). Dented iron half-helm with two short horns and a short nose
guard, round eye sockets with big glowing amber eyes, white teeth with one missing. Tattered teal mantle and
cape, belt with a rag loincloth, wooden buckler, chipped rusty short sword.
Attack: lunging stab with the short sword, steel-grey smear arc.
```

**스켈레톤 2단계 — 해골 기사** (1단계 이미지를 첨부)
```
The same skeleton, evolved into a skeleton knight: the horned half-helm now has cheek guards and a teal crest,
glowing amber eyes and white teeth still visible through the helm. Breastplate embossed with ribs, steel pauldrons,
greaves, teal tabard and a fuller cape. Clean (no rust) greatsword.
Attack: big overhead greatsword swing.
```

**스켈레톤 3단계 — 해골 왕** (2단계 이미지를 첨부)
```
The same skeleton, evolved into a skeleton king: a hornless gold crown with a blue soul gem and small blue soul
flames licking from its points, blue soul fire in the eye sockets and floating around one cupped hand. Steel
breastplate with gold rib filigree, swaying teal royal cape with a gold hem, ornate greatsword glowing blue.
Attack: soul-fire slash, blue flame arc.
```

### 슬라임 (Lv 1 → 6 → 12)

**슬라임 1단계 — 슬라임 기사**
```
A small glossy aqua-teal jelly slime hero (not green). Curved crescent shadow on its lower side, a reflected rim
light, two big shiny eyes. It wears a little knight helmet with a gold band and a red plume, a red cape, and holds a
tiny sword.
Idle frames: squash and stretch. Attack: hop forward with a sword slash.
```

**슬라임 2단계 — 큰 슬라임 기사** (1단계 이미지를 첨부)
```
The same slime, bigger: winged knight helmet with a longer red plume, determined brows, red heater shield with a
gold droplet mark, longer sword.
Attack: shield bash with an 8-ray white impact star.
```

**슬라임 3단계 — 왕관 슬라임** (2단계 이미지를 첨부)
```
The same slime, largest: a ruby gem core glowing inside the jelly, the steel knight helm now crowned with a gold
circlet with a ruby orb on its tall point, plume behind, red cape with an ermine edge, gold-hilted sword.
(Not a plain crowned green king slime.)
Attack: a red beam fired from the ruby core.
```

### 안드로이드 (Lv 1 → 6 → 12)

**안드로이드 1단계**
```
A small cute android hero. Boxy steel head with a dark visor screen face showing two cyan pixel eyes, a blinking
antenna bulb, steel ear blocks with orange LEDs. Blue chest plate with a glowing core, steel boots with blue toe
caps, one arm is a cannon.
Frame 2: screen eyes blink. Attack: straight cyan laser bolt from the arm cannon with a small muzzle star,
screen eyes as "> <".
```

**안드로이드 2단계 — 강화 안드로이드** (1단계 이미지를 첨부)
```
The same android, upgraded: same screen face and ear blocks, added blue shoulder and knee plates, chunkier boots,
a twin-barrel forearm cannon.
Attack: two parallel cyan bolts with muzzle stars.
```

**안드로이드 3단계 — 메카** (2단계 이미지를 첨부)
```
The same android as a compact mech: wider armoured body with a big glowing core, a brow plate with a single sensor
fin, a jet booster pack with small flickering exhaust (hovering slightly in the idle frames), heavy sabatons, a
large cannon.
Attack: big wide cyan beam.
```

---

## [C] 다시 뽑을 때 붙이는 고침 문장

| 문제 | 붙일 문장 |
|---|---|
| 픽셀이 뭉개지거나 크기가 제각각 | `Strict pixel grid: every pixel is an identical square, no anti-aliasing, no blur.` |
| 너무 자세함(일러스트처럼 보임) | `Lower detail: this must read at 48x48 pixels; fewer, bigger shapes, max 3 tones per material.` |
| 왼쪽을 봄 | `The character faces RIGHT (toward the right edge of the image).` |
| 3칸이 아님 / 칸 크기가 다름 | `Exactly 3 equal 48x48 frames in one horizontal row, same character size and position in each.` |
| 배경에 무늬나 그림자 | `Background is pure flat #FF00FF only.` |
| 어딘가에서 본 캐릭터 같음 | `Make it clearly original: change the colour scheme and silhouette away from any famous character.` |
| 프레임마다 얼굴·옷이 달라짐 | `Same character in all 3 frames; only the pose changes.` |

## [D] 받아들이기 전 체크

- [ ] 3칸, 칸마다 같은 크기, 오른쪽을 봄
- [ ] 배경이 마젠타 단색
- [ ] 외곽선이 끊기지 않음, 왼쪽 위 빛
- [ ] 48×48로 줄였을 때도 얼굴·무기가 읽힘 (이미지를 아주 작게 줄여 보기)
- [ ] 유명 캐릭터와 닮지 않음 (예전 검토에서 걸렸던 것: 초록 옷 궁수/마법사≈링크, 스켈레톤≈샌즈,
      슬롯 별≈슈퍼스타 — 비슷하면 다시 뽑기)
- [ ] 진화형은 앞 단계와 같은 캐릭터로 보임
