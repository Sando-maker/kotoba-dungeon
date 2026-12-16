# 나노바나나 3용 몬스터·보스 도트 프롬프트

몬스터 30종과 보스 11종, 모두 41장을 위한 프롬프트예요. 쓰는 법은 캐릭터 프롬프트(`nanobanana-meta-prompt.md`)와 같아요.
[A] 공통 블록에 [B]의 몬스터 블록 하나를 이어 붙여서 생성해요.

## 쓰는 법

1. **기준 1장 먼저**: [A]의 일반 몬스터용 블록에 `슬라임`을 붙여 생성하고, 마음에 드는 것을 고릅니다.
2. **같은 화풍 유지**: 나머지는 그 이미지를 첨부하고 첫 줄에 이 문장을 넣습니다.
   `Match the art style, outline and shading of the attached reference exactly, but draw the new creature below.`
   (보스는 보스 하나를 먼저 뽑아서 보스 기준으로 씁니다.)
3. **저장**: `C:\Users\상도님\Desktop\sangdo-kanji\nanobanana\monsters\` 폴더에 표의 **파일 이름**으로 저장합니다.
   다시 뽑은 건 `slime_2.png`처럼 번호를 붙이면 됩니다.
4. 저(Claude)에게 "넣었어"라고 하면 캐릭터와 같은 방식으로 변환합니다. 일반 몬스터는 64×64, 보스는 96×96으로,
   둘 다 2배 촘촘한 도트입니다. 화면에 보이는 크기는 지금과 같아요.

## 게임 쪽 규칙

| 항목 | 일반 몬스터 | 보스 |
|---|---|---|
| 프레임 | 대기 1, 대기 2 (가로 2칸, 공격 프레임 없음) | 같음 |
| 대기 2 | 몸이 1px 눌리거나 뜸, 날개·팔다리·꼬리 흔들림. **눈 깜박임 금지** (두 프레임이 번갈아 보여서 반쯤 감은 눈처럼 보임) | 같음 + 오라·불꽃 흔들림 |
| 방향 | 3/4 시점, **왼쪽**을 봄 (주인공이 왼쪽에 있음) | 같음 |
| 크기감 | 작고 통통한 치비 크리처 | 크고 위압감 있게, 왕관이나 오라 같은 보스 표시 |
| 나머지 | 1px 외곽선, 왼쪽 위 빛, 32색 팔레트, 마젠타 배경 | 같음 |

---

## [A] 공통 블록

### 일반 몬스터용 (30종)

```
Pixel art sprite sheet for an original fantasy roguelike game.
Layout: ONE creature shown in exactly 2 frames side by side in a single row, nothing else in the image.
Frame 1: idle. Frame 2: idle variation (body squashed or lifted by 1 pixel, wings / limbs / tail swayed). The eyes
stay OPEN in both frames (no blinking).
Style: crisp hand-placed pixel art, cute chibi monster, round chunky shapes, big expressive eyes, saturated colours,
big glossy highlights, 3/4 view facing LEFT. Small enemy: the whole creature fits a square, about as tall as wide.
Every pixel the same size on a strict grid; no anti-aliasing, no blur, no gradients, no dithering noise, no text,
no UI, no border, no frame numbers.
Outline: closed 1-pixel dark outline in #140c1c around every part; inner lines in a darker tone of the local colour.
Light from the TOP-LEFT, 3 to 4 tones per material. A small flat oval contact shadow under it in #140c1c
(flying creatures: the shadow a little below, apart from the body).
Palette: use ONLY these colours: #140c1c #2b2238 #544463 #8f7fa3 #efe6d6 #4a2b26 #8b5236 #d99a66 #f07c2e
#ffd56b #8e2433 #e0475a #2b6a3c #62c45a #2f5aa8 #7fd6ff #f9dcc4 #eeb594 #f2899b #1c2650 #5b8fe0 #4b2a7a
#8a55c9 #c9a2f0 #123a40 #23817a #5cc9b4 #ffffff #dfe4ee #97a1b8 #4d566e #b4ef80.
Background: solid flat magenta #FF00FF everywhere outside the creature (no texture).
Originality: an original design. Do not imitate any existing game, anime or franchise creature (no Pokemon,
Dragon Quest, MapleStory, Mario, Zelda, Final Fantasy, Monster Hunter, Undertale look-alikes).
Creature:
```

### 보스용 (11종)

```
Pixel art sprite sheet for an original fantasy roguelike game: a BOSS.
Layout: ONE boss shown in exactly 2 frames side by side in a single row, nothing else in the image.
Frame 1: idle. Frame 2: idle variation (breathing, body 1 pixel higher or lower, aura / flames / cape / tentacles
swayed). The eyes stay OPEN in both frames.
Style: crisp hand-placed pixel art, chunky and imposing but still chibi-proportioned, clear boss markers (a crown,
an aura, horns or glowing parts), saturated colours, 3/4 view facing LEFT, fills a square frame.
Every pixel the same size on a strict grid; no anti-aliasing, no blur, no gradients, no dithering noise, no text,
no UI, no border, no frame numbers.
Outline: closed 1-pixel dark outline in #140c1c; coloured inner lines. Light from the TOP-LEFT, 3 to 4 tones per
material, glowing parts in the light colours of the palette. A flat oval contact shadow in #140c1c.
Palette: use ONLY these colours: #140c1c #2b2238 #544463 #8f7fa3 #efe6d6 #4a2b26 #8b5236 #d99a66 #f07c2e
#ffd56b #8e2433 #e0475a #2b6a3c #62c45a #2f5aa8 #7fd6ff #f9dcc4 #eeb594 #f2899b #1c2650 #5b8fe0 #4b2a7a
#8a55c9 #c9a2f0 #123a40 #23817a #5cc9b4 #ffffff #dfe4ee #97a1b8 #4d566e #b4ef80.
Background: solid flat magenta #FF00FF everywhere outside the boss (no texture).
Originality: an original design. Do not imitate any existing game, anime or franchise character or monster.
Boss:
```

---

## [B] 몬스터 블록

### 1층 무리 (구역 0~1: 가나, N5)

| 파일 이름 | 이름 | 블록 |
|---|---|---|
| `slime.png` | 슬라임 | `A round green jelly slime (grass green, not teal) with a big shine, two round black eyes and a small open happy mouth, a leaf stuck on its head. Frame 2: squashed wider and lower.` |
| `bat.png` | 박쥐 | `A small round purple bat with oversized ears, tiny fangs and big pink eyes, leathery wings with lilac membranes. Flying. Frame 2: wings swept down.` |
| `rat.png` | 쥐 | `A plump grey-brown dungeon rat standing on all fours, pink ears and nose, a long pink tail curled up, a chipped front tooth, holding a crumb of cheese. Frame 2: tail and whiskers flick.` |
| `mushroom.png` | 버섯 | `A walking mushroom creature (not a person wearing a cap): a wide red-orange cap with cream spots, a stubby stem body with a grumpy face on the stem, two little root feet. Frame 2: cap bounces down.` |
| `snail.png` | 달팽이 | `A chubby snail with a spiral shell in teal and gold rings, cream soft body, eyes on tall stalks with a curious look, a faint slime trail. Frame 2: eye stalks lean forward.` |
| `mole.png` | 두더지 | `A whole-body chubby mole standing on a small dirt mound (not just a head poking out of a hole): dark brown fur, pink star nose, round mining goggles pushed up on its forehead, big shovel claws. Frame 2: claws raised.` |
| `will_o_wisp.png` | 반딧불 도깨비불 | `A floating will-o'-wisp: a teardrop of pale green-cyan flame with a cute face inside, two tiny firefly sparks orbiting it, a little lantern-like glow. Floating, shadow apart below. Frame 2: flame tip flickers the other way.` |
| `moss_turtle.png` | 이끼 거북 | `An old, slow tortoise (wise, wrinkled, not a baby starter creature) whose domed shell is a mossy boulder with tiny glowing mushrooms and a fern sprout, grey-green scaly legs, sleepy heavy-lidded eyes. Frame 2: head stretched out further.` |
| `jelly_octopus.png` | 젤리 문어 | `A small translucent pink-lilac jelly octopus floating, round head with a shine, six curly tentacles, big sparkly eyes, a few bubbles. Frame 2: tentacles curl the other way.` |
| `hedgehog.png` | 가시 고슴도치 | `A round angry hedgehog with long sharp spines in dark brown tipped with gold, tan face, tiny red nose, puffed cheeks. Frame 2: spines bristle out wider.` |

### 2층 무리 (구역 2~3: N4, N3)

| 파일 이름 | 이름 | 블록 |
|---|---|---|
| `goblin.png` | 고블린 | `A short green goblin with long droopy ears, a crooked grin with one tooth, a leather vest and a patched loincloth, holding a spiked wooden club. Frame 2: club lifted.` |
| `wolf.png` | 늑대 | `A grey-blue dire wolf cub-sized but fierce, thick neck ruff, amber eyes, bared fangs, low stalking pose. Frame 2: ears back, head lower.` |
| `spider.png` | 거미 | `A round black-violet cave spider with eight eyes in two rows (red), a hairy body with an orange hourglass mark, eight bent legs. Frame 2: front legs raised.` |
| `snake.png` | 뱀 | `A coiled green snake with yellow diamond patterns, a cream belly, golden slit eyes, forked red tongue out. Frame 2: head higher, tongue in.` |
| `treant.png` | 나무 정령 | `A small walking tree spirit: a stumpy oak trunk body with a face in the bark (knot eyes glowing yellow-green), branch arms with leaves, root feet, a bird nest on top. Frame 2: branches sway.` |
| `mimic.png` | 미믹 상자 | `A treasure chest mimic: wooden chest with iron bands and a gold lock, the lid open as a mouth with rows of teeth and a long pink tongue, one eye peeking from inside, gold coins spilling. Frame 2: lid opens wider.` |
| `werewolf.png` | 늑대인간 | `A hunched werewolf standing on two legs, dark brown fur, torn grey trousers, long claws, glowing yellow eyes, a small full moon glow behind its head. Frame 2: shoulders heave.` |
| `orc_warrior.png` | 오크 전사 | `A stocky orc warrior with olive-green skin, tusks, a topknot, a spiked iron pauldron and fur belt, holding a big one-handed axe. Frame 2: axe raised slightly.` |
| `satyr.png` | 사티로스 | `A mischievous satyr: goat legs with hooves, curly horns, a scruffy beard, a cheeky grin, a vine wreath, playing a reed pan flute. Frame 2: hops on one hoof, music note.` |
| `gargoyle.png` | 가고일 | `A small stone gargoyle with bat wings, chipped grey stone skin, curved horns, glowing orange eyes, crouching on a broken pedestal piece. Frame 2: wings half open.` |

### 3층 무리 (구역 4~7: N2 ~ 한자검정 1급)

| 파일 이름 | 이름 | 블록 |
|---|---|---|
| `ogre.png` | 오거 | `A big-bellied ogre with dusty pink-orange skin, one snaggletooth, a single tuft of hair, a bone necklace, holding a tree-trunk club. Frame 2: belly and club bob.` |
| `ghost.png` | 유령 | `A floating sheet-like ghost, pale lilac-white with a wavy tail, hollow dark eyes with cyan pupils, a sad wavy mouth, holding a tiny lantern. Floating. Frame 2: tail waves.` |
| `scorpion.png` | 전갈 | `A desert scorpion with a glossy red-brown armoured shell, big pincers, a segmented tail arched high with a glowing purple stinger. Frame 2: pincers snap open.` |
| `golem.png` | 골렘 | `A blocky stone golem made of mossy grey bricks, a glowing cyan rune on its chest and cyan eyes, huge fists. Frame 2: fists lower, rune brighter.` |
| `skeleton_knight.png` | 해골 기사 | `An enemy skeleton knight (not cute, not the player's skeleton): rusty dark armour, a cracked round shield with a skull crest, a notched longsword, red glowing eye sockets, tattered purple cloak. Frame 2: cloak sways.` |
| `harpy.png` | 하피 | `A harpy: a bird-woman with large feathered wings in teal and gold instead of arms, taloned bird legs, wild feathered hair, a sly grin. Flying. Frame 2: wings up.` |
| `lich.png` | 리치 | `A lich sorcerer: a skull face under a deep purple hood, glowing green eyes, purple robe with gold trim, a staff topped with a green crystal orb and a floating rune. Frame 2: robe hem and orb glow shift.` |
| `chimera.png` | 키메라 | `A chimera: a lion body and maned head, small goat horns, bat wings, and a snake for a tail that looks the other way, red-gold colours. Frame 2: snake tail and wings move.` |
| `shadow_assassin.png` | 그림자 암살자 | `A shadow assassin: a dark indigo hooded figure whose body fades into wisps at the edges, only two sharp white eyes visible, a curved dagger in each hand. Frame 2: wisps shift.` |
| `crystal_golem.png` | 수정 골렘 | `A golem made of violet and cyan crystal shards with a dark stone core, glowing facets, a crystal crown of spikes on its shoulders. Frame 2: shards glint in other places.` |

## [B] 보스 블록

| 파일 이름 | 이름 | 블록 |
|---|---|---|
| `king_slime.png` | 킹 슬라임 | `A giant green slime king with a tilted gold crown with red gems, a royal red cape draped on its back, a smug face, small slimes bubbling at its base. Frame 2: squashed wider, crown wobbles.` |
| `mushroom_king.png` | 버섯 대왕 | `A huge mushroom king creature: a giant purple cap with glowing yellow spots, a stern old face on the stem with a long white moss beard, a crown of small mushrooms, root legs, spores floating. Frame 2: spores drift, cap lower.` |
| `snail_queen.png` | 거대 달팽이 여왕 | `A giant snail queen with a tall spiral shell decorated like a castle tower with gold trim and a gem, a jewelled tiara between her eye stalks, elegant half-lidded eyes. Frame 2: eye stalks sway.` |
| `goblin_chief.png` | 고블린 대장 | `A goblin chieftain, bigger and fatter than goblins: a skull helmet with horns, a wolf-pelt cape, war paint, a big jagged cleaver, gold earrings. Frame 2: cleaver raised, pelt sways.` |
| `giant_spider.png` | 대왕 거미 | `A giant queen spider, black and dark violet with a glowing red crown-like crest of eyes, gold markings on its abdomen, long spiked legs, silk strands hanging. Frame 2: legs raise, strands sway.` |
| `minotaur.png` | 미노타우로스 | `A minotaur: a muscular bull-headed warrior with huge curved horns, a gold nose ring, dark brown fur, a leather war skirt, a massive double-bladed axe. Frame 2: steam from the nostrils, axe shifts.` |
| `cyclops.png` | 사이클롭스 | `A cyclops giant: one huge eye in the middle of the forehead, grey-blue skin, a brown fur loincloth, a stone club studded with crystals, a single horn. Frame 2: shoulders heave, club lower.` |
| `dragon.png` | 용 | `A red dragon: crimson scales with a gold belly, big horns, spread wings, a long tail, small flames at the mouth, gem-like amber eyes. Frame 2: wings up, flame bigger.` |
| `demon_lord.png` | 마왕 | `The demon king: a tall dark armoured demon with large curved black horns and a spiked crown, a red-lined black cape, glowing red eyes, a purple flame aura around him, holding a dark greatsword. Frame 2: aura and cape flicker.` |
| `lava_fiend.png` | 용암 마인 | `A lava fiend: a hulking body of black cooling rock with glowing orange lava cracks, a molten core in the chest, flames for hair, dripping lava hands. Frame 2: lava drips, flames shift.` |
| `hydra.png` | 머리 셋 히드라 | `A three-headed hydra: a green-teal serpentine body with three long necks, each head a different expression (angry, sly, sleepy), gold belly scales, a spiked tail. Frame 2: the three necks sway in different directions.` |

---

## [C] 다시 뽑을 때 붙이는 고침 문장

| 문제 | 붙일 문장 |
|---|---|
| 프레임이 3칸 이상 / 1칸 | `Exactly 2 equal frames in one horizontal row.` |
| 오른쪽을 봄 | `The creature faces LEFT (toward the left edge of the image).` |
| 두 번째 프레임에서 눈을 감음 | `Eyes open in both frames; frame 2 only moves the body.` |
| 너무 자세함 | `Lower detail: fewer, bigger shapes, max 4 tones per material.` |
| 유명 몬스터와 닮음 | `Make it clearly original: change the colours, proportions and silhouette.` |
| 픽셀이 뭉개짐 | `Strict pixel grid: every pixel is an identical square, no anti-aliasing, no blur.` |

## [D] 예전 검토에서 걸렸던 닮은꼴 (피하기)

- 두더지: 구멍에서 머리만 내민 모습은 피하기(닮은꼴 지적). 몸 전체와 고글로.
- 이끼 거북: 어린 풀 거북 모습은 피하기. 늙고 큰 바위 등딱지로.
- 버섯: 버섯 모자를 쓴 아이 모습은 피하기. 버섯 자체가 몬스터인 모습으로.
- 슬롯 별, 폭탄 정령, 유령 계열: 유명 게임의 별, 폭탄 캐릭터, 보라 유령과 비슷하면 다시 뽑기.
