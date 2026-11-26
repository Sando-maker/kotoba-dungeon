# 일본어 로그라이크 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 일본어 문제(가나 → JLPT N5~N1 → 한자검정 준1급/1급 근사)를 맞히며 던전을 내려가는 정적 브라우저 로그라이크를 만들고 Claude Artifact로 게시한다.

**Architecture:** 빌드 시점에 Python 스크립트가 EDRDG 사전(KANJIDIC2, JMdict)과 JLPT 단어 목록을 구역별 문제 JSON으로 가공한다. 오답 보기 후보도 빌드 시점에 전체 사전을 보고 만들어 '실제로도 맞는 답'을 걸러낸다. 게임은 바닐라 JS ES 모듈로, 순수 로직 모듈(전투·런·아이템·저장)과 화면(UI) 모듈을 분리한다.

**Tech Stack:** Python 3.12 표준 라이브러리만 (`xml.etree`, `gzip`, `json`, `unittest`), 실행은 `py`. 바닐라 JS (ES modules), HTML, CSS. Node 없음 → JS 테스트는 브라우저 테스트 페이지(`web/tests/test.html`)에서 실행. 로컬 서버는 `py -m http.server`.

**Spec:** `docs/2026-11-26-japanese-roguelike-design.md`

## Global Constraints

- 정답 데이터는 반드시 사전에서 자동 생성. 손으로/기억으로 쓴 정답 금지 (가나표 제외 — 가나는 고정 표준표).
- 오답 보기에 그 문제의 실제로도 맞는 답이 들어가면 안 된다.
- 문제는 모두 4지선다, 보기 4개는 서로 달라야 한다.
- 게임 UI 텍스트는 한국어. 해설의 뜻은 사전의 영어 gloss (참고용). "뜻 고르기" 문제는 없음.
- 구역: 0 가나, 1 N5, 2 N4, 3 N3, 4 N2, 5 N1, 6 한자검정 준1급(근사), 7 한자검정 1급(근사).
- 한자검정 근사: 상용 외 + JIS X 0208 제1수준(구 16–47) → 구역 6, JIS 제2수준(구 48–84) → 구역 7. 게임 내에 "근사치" 표시.
- 서버 없음, 정적 파일만. Artifact 한도: 파일당 16MB, 총 64MB.
- 저장은 localStorage만.
- 크레딧 화면에 출처 표기: KANJIDIC2·JMdict (EDRDG, CC BY-SA 4.0), JLPT 단어 목록 출처(CC BY 계열).
- 원본 사전 파일은 배포물에 포함하지 않음.
- 외부 파일 다운로드는 실행 전에 사용자에게 파일명·출처·크기를 말하고 허락받는다.

## Review Focus

1. **읽기가 여러 개인 단어** (예: 一日 = いちにち/ついたち, JMdict `re_restr` 포함) → 어떤 읽기도 오답 보기로 나오면 안 됨. → Task 3 `test_distractors_exclude_all_valid_readings`.
2. **보기 중복** (변형 규칙이 같은 문자열을 두 번 만들거나 정답과 같아짐) → 항상 서로 다른 보기 4개. → Task 3 `test_choices_unique`, Task 5 `buildChoices unique`.
3. **오답 후보가 3개 미만인 항목** (짧은 단어, 희귀 부수) → 빌드에서 제외, 게임이 깨진 문제를 내지 않음. → Task 3 `test_items_with_few_distractors_dropped`.
4. **망가진/구버전 저장 데이터** (JSON 깨짐, 스키마 버전 다름) → 크래시 없이 새로 시작. → Task 7 `load corrupt save`.
5. **판 도중 새로고침** → 같은 전투, 같은 체력, 같은 문제로 복귀하고 타이머는 처음부터 다시. → Task 7 `resume mid-battle`.

---

## File Structure

```
tools/
  build_data.py          # 진입점: 원본 → web/data/zone{0..7}.json
  sources.py             # 원본 파서 (KANJIDIC2, JMdict, JLPT CSV)
  zones.py               # 항목 → 구역 배정
  distractors.py         # 오답 후보 생성 + 유효답 제외
  kana.py                # 가나 표준표, 구역 0 생성
  tests/test_*.py        # unittest
  tests/fixtures/        # 작은 XML/CSV 조각
raw/                     # 다운로드한 원본 (git·배포 제외)
web/
  index.html
  css/style.css
  data/zone0.json … zone7.json
  js/rng.js              # 시드 RNG
  js/balance.js          # 모든 수치 상수
  js/question.js         # 문제 뽑기, 보기 구성
  js/characters.js
  js/items.js            # 아이템 정의 + 훅
  js/combat.js           # 전투 상태 전이 (순수)
  js/run.js              # 층/구역 진행, 보상, 레벨업 (순수)
  js/meta.js             # 영구 해금, 오답 노트
  js/save.js             # localStorage 직렬화
  js/placement.js        # 실력 진단
  js/ui/*.js             # 화면들 (title, select, battle, reward, result, credits)
  js/main.js             # 화면 전환 + 연결
  tests/harness.js       # 최소 assert 러너, 결과를 #result에 "ALL PASS" 또는 실패 목록으로 출력
  tests/test.html
  tests/*.test.js
.claude/launch.json      # "web" 서버: py -m http.server 8000 --directory web
```

## 데이터 형식 (Task 1~4가 만들고 Task 5 이후가 소비)

`web/data/zone{N}.json`:

```json
{
  "zone": 6,
  "items": [
    {
      "id": "w:1234567:r",        // 유형별로 고유
      "type": "reading",          // "kana" | "reading" | "writing" | "kanji_on" | "kanji_kun" | "yoji"
      "prompt": "完璧",           // 문제로 보여줄 것
      "answer": "かんぺき",
      "distractors": ["かんへき","がんぺき","かんぺっき","かんべき","かんぺ","かんびき"],  // 3~8개, 모두 유효답 아님, 서로 다르고 answer와 다름
      "gloss": "perfect; flawless", // 해설용 영어 (가나는 로마자)
      "hint": "perfect; flawless"   // writing 문제에서만: 프롬프트에 함께 보여줄 단서
    }
  ]
}
```

---

### Task 1: 프로젝트 뼈대 + 원본 데이터 받기 + 파서

**Files:**
- Create: `.gitignore` (`raw/`), `tools/sources.py`, `tools/tests/test_sources.py`, `tools/tests/fixtures/kanjidic2_min.xml`, `tools/tests/fixtures/jmdict_min.xml`, `tools/tests/fixtures/jlpt_min.csv`, `tools/fetch_raw.ps1`

**Interfaces:**
- Produces:
  - `parse_kanjidic(path) -> dict[str, Kanji]`, `Kanji = {"literal": str, "grade": int|None, "jis_row": int|None, "radical": int, "on": list[str] (カタカナ→ひらがな 변환), "kun": list[str] (点·- 제거한 순수 읽기, 중복 제거), "meanings": list[str] (영어만)}`
  - `parse_jmdict(path) -> list[Entry]`, `Entry = {"seq": int, "kebs": list[str], "rebs": list[{"text": str, "restr": list[str]}], "glosses": list[str], "misc": set[str] (예: "yoji", "uk"), "pri": set[str]}`
  - `valid_readings(entry, keb) -> set[str]` — 그 표기에 대해 맞는 모든 읽기 (`restr`가 비었거나 keb를 포함하는 reb)
  - `parse_jlpt_csv(path) -> dict[int, int]` — JMdict seq → JLPT 레벨(5..1)
- `.gz` 입력도 그대로 받는다 (`gzip.open`).

- [ ] **Step 1:** 폴더에서 `git init`. `.claude/launch.json`에 `{"name":"web","runtimeExecutable":"py","runtimeArgs":["-m","http.server","8000","--directory","web"],"port":8000}` 작성.
- [ ] **Step 2: 원본 출처 확인 후 사용자 허락.** 받을 파일:
  - `http://www.edrdg.org/kanjidic/kanjidic2.xml.gz` (~1.5MB)
  - `http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz` (~10MB)
  - JLPT 단어 목록: JMdict seq가 들어 있는 CC BY(-SA) CSV (후보: GitHub `stephenmk/yomitan-jlpt-vocab`의 n5~n1 CSV). 먼저 저장소 존재·라이선스·열 이름을 확인하고, 없으면 대안(JMdict seq 대신 표기+읽기로 매칭하는 Waller 기반 목록)을 찾아 `parse_jlpt_csv`의 매칭 방식을 그에 맞춘다.
  - 파일명·출처·크기를 사용자에게 말하고 허락받은 뒤 `tools/fetch_raw.ps1`로 `raw/`에 받는다.
- [ ] **Step 3: 실패 테스트 작성** — `tools/tests/test_sources.py`:
  - `test_kanjidic_fields`: 픽스처의 `璧` → `jis_row` 가 48 이상, `on` 에 `"へき"`, `grade is None`; `日` → `grade == 1`, `kun` 에 `"ひ"` (`ひ.` 같은 표기 정리됨).
  - `test_valid_readings_respects_restr`: 픽스처 항목(kebs `["一日"]`, rebs `いちにち`, `ついたち`, `いちじつ`) → `valid_readings(e,"一日") == {"いちにち","ついたち","いちじつ"}`; `restr`가 다른 keb로만 묶인 reb는 빠진다.
  - `test_yoji_misc`: yoji 픽스처 항목의 `misc` 에 `"yoji"`.
  - `test_jlpt_csv`: 픽스처 → `{seq: level}`.
- [ ] **Step 4:** `py -m unittest discover -s tools/tests -v` → FAIL (모듈 없음).
- [ ] **Step 5:** `tools/sources.py` 구현. JMdict는 엔티티(`&yoji;`)를 쓰므로 `xml.etree.ElementTree.XMLParser`에 DTD 엔티티를 이름 그대로 문자열로 정의해 넘기거나, 파싱 전 `&(\w+);` → `\1` 치환. 큰 파일은 `iterparse` + `elem.clear()`.
- [ ] **Step 6:** 같은 명령 → PASS. 실제 `raw/` 파일에 대해 `py -c "from tools.sources import *; print(len(parse_kanjidic('raw/kanjidic2.xml.gz')))"` → 13,000 이상.
- [ ] **Step 7:** 커밋 `feat: data source parsers`.

### Task 2: 구역 배정

**Files:** Create `tools/zones.py`, `tools/tests/test_zones.py`

**Interfaces:**
- Consumes: Task 1 타입.
- Produces:
  - `JOUYOU_GRADES = {1,2,3,4,5,6,8}`
  - `kanji_zone(k: Kanji) -> int|None` — 상용 → None(JLPT 구역 소속), JIS 행 16–47 → 6, 48–84 → 7, 그 외 None(출제 안 함).
  - `word_zone(entry, keb, jlpt: dict[int,int], kanji: dict) -> int|None` — JLPT 목록에 있으면 `6 - level` (N5→1 … N1→5). 없으면 표기 안 한자 중 가장 높은 `kanji_zone`. 상용만으로 된 JLPT 외 단어는 `misc`에 `yoji`가 있을 때만 6, 아니면 None.

- [ ] **Step 1: 실패 테스트** — `test_jlpt_word_zone` (N1 단어 → 5, N5 → 1), `test_rare_kanji_word_zone` (`完璧` → 7, 제1수준 상용외 한자 포함 단어 → 6), `test_jouyou_yoji_non_jlpt_zone6`, `test_jouyou_plain_non_jlpt_none`.
- [ ] **Step 2:** 실행 → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** 커밋 `feat: zone assignment`.

### Task 3: 오답 후보 생성

**Files:** Create `tools/distractors.py`, `tools/tests/test_distractors.py`

**Interfaces:**
- Produces:
  - `reading_mutations(reading: str) -> list[str]` — 그럴듯한 변형: 탁음/반탁음 토글(か↔が, は↔ば↔ぱ), 장음 추가/삭제(う·い 장음, ょう↔ょ), 촉음 추가/삭제(っ), 요음 크기 토글(きよ↔きょ). 원본과 같은 것은 제외.
  - `reading_distractors(answer, valid: set[str], pool: list[str], rng) -> list[str]` — 변형을 먼저 쓰고, 모자라면 같은 구역 풀에서 길이 ±1, 첫 글자 같은 읽기를 채움. `valid` 에 있는 것은 전부 제외, 중복 제거, 최대 8개.
  - `writing_distractors(keb, reading, kanji_by_on: dict[str, list[str]], all_kebs: set[str], rng) -> list[str]` — keb의 한 글자를 같은 음독을 가진 다른 한자로 바꾼 것. 결과가 `all_kebs`(실재 단어)에 있으면 제외.
  - `kanji_reading_distractors(k, same_radical: list[Kanji], rng, kind: "on"|"kun") -> list[str]` — 같은 부수 한자의 읽기에서, `k`의 모든 on/kun 읽기 제외.
  - `yoji_blank(keb, kanji_by_on, all_yoji: set[str], rng) -> (prompt, answer, distractors)|None` — 한 글자를 ○로, 오답은 같은 음독 한자이며 끼워 넣었을 때 `all_yoji`에 있는 다른 사자성어가 되면 제외.
  - 모든 함수: 결과가 3개 미만이면 `[]`(또는 None) → 빌드에서 그 항목 제외.

- [ ] **Step 1: 실패 테스트:**
  - `test_mutations_examples`: `"かんぺき"` 의 변형에 `"がんぺき"`, `"かんべき"` 포함, `"かんぺき"` 미포함.
  - `test_distractors_exclude_all_valid_readings`: answer `いちにち`, valid `{いちにち,ついたち,いちじつ}`, 풀에 `ついたち` 포함 → 결과에 `ついたち`·`いちじつ` 없음.
  - `test_choices_unique`: 결과에 중복 없음, answer 없음.
  - `test_writing_excludes_real_words`: `all_kebs`에 있는 치환 결과는 안 나옴.
  - `test_items_with_few_distractors_dropped`: 후보 2개뿐인 입력 → `[]`.
  - `test_yoji_blank_excludes_other_yoji`.
  - 시드 고정 `random.Random(1)`로 결정적.
- [ ] **Step 2:** `py -m unittest tools.tests.test_distractors -v` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** 커밋 `feat: distractor generation`.

### Task 4: 가나 구역 + 빌드 진입점 + 실데이터 생성

**Files:** Create `tools/kana.py`, `tools/build_data.py`, `tools/tests/test_kana.py`, `tools/tests/test_build.py`; 생성물 `web/data/zone0.json … zone7.json`

**Interfaces:**
- Produces:
  - `kana.py`: `HIRAGANA: dict[str,str]` (가나→헵번식 로마자, 기본 46 + 탁음·반탁음 + 요음), `KATAKANA` 동일, `LOOKALIKES: list[set[str]]` (예: {さ,ち}, {ぬ,め}, {は,ほ}, {シ,ツ}, {ソ,ン}, {ク,ケ,タ}), `zone0_items(rng) -> list[item]` — 유형 `kana`: 가나→로마자, 로마자→가나, 히라↔가타. 오답은 닮은꼴 우선.
  - `build_data.py`: `build(raw_dir, out_dir, seed=20261126) -> dict[int,int]` (구역별 항목 수). CLI: `py -m tools.build_data`.
  - 문제 유형 배정:
    - JLPT 단어(구역 1–5): `reading` (kana-only 단어·`uk` 단어 제외), `writing`(hint=첫 gloss).
    - 구역 6–7 단어: `reading`, `writing`. 한자: `kanji_on`, `kanji_kun`(읽기 있는 것만). 사자성어: `yoji`.
  - 구역당 항목 상한 4,000개: `pri`(ichi1/news1/nf01–24) 있는 것 우선, 나머지는 시드 셔플 순.
  - 같은 구역 안에서 `id` 고유.

- [ ] **Step 1: 실패 테스트** — `test_kana_table_size` (히라가나 기본 46자 포함), `test_kana_lookalike_distractors`, `test_build_on_fixtures` (픽스처 raw 디렉터리로 build → 각 항목이 데이터 형식 만족: 보기 3개 이상, answer ∉ distractors, 중복 없음, writing에 hint 있음).
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 단위 테스트 → PASS.
- [ ] **Step 5: 실데이터 빌드** `py -m tools.build_data` → 구역별 개수 출력. 기대: 모든 구역 > 300개, 각 파일 < 5MB, 총 < 30MB. 넘으면 상한을 낮춘다.
- [ ] **Step 6: 표본 확인** 구역 5·6·7에서 무작위 10개씩 출력해 정답이 맞는지, 오답이 너무 뻔하지 않은지 눈으로 본다. 이상하면 Task 3 규칙 조정.
- [ ] **Step 7:** 커밋 `feat: build zone data` (생성된 `web/data/*.json` 포함).

### Task 5: JS 기반 — RNG, 수치, 문제 선택, 테스트 러너

**Files:** Create `web/js/rng.js`, `web/js/balance.js`, `web/js/question.js`, `web/tests/harness.js`, `web/tests/test.html`, `web/tests/question.test.js`

**Interfaces:**
- Produces:
  - `rng.js`: `makeRng(seed:number) -> {next():number /*[0,1)*/, int(n):number, pick(arr), shuffle(arr):arr, state():number}`, `rngFromState(state)` — 저장/복원 가능.
  - `balance.js`: `export const B = { baseHp:30, baseAtk:10, hpPerLevel:5, atkPerLevel:2, expToNext:(lv)=>10*lv, expPerCorrect:(zone)=>2+zone, goldPerCorrect:(zone)=>1+zone, questionsPerEnemy:[3,5], enemyHp:(zone,floor)=>…, enemyAtk:(zone,floor)=>…, timeLimitSec:(zone)=> zone>=5?25:20, floorsPerZone:5, startLevelBonusPerZone:3, comboBonus:0.1, comboCap:2.0, wrongNoteWeight:3, wrongNoteClearAfter:2 }` — `enemyHp`·`enemyAtk`는 빌더가 정함(적 1마리 ≈ 문제 3~5개).
  - `harness.js`: `test(name, fn)`, `assert(cond, msg)`, `assertEq(a, b, msg)`, `run()` → 끝나면 `#result` 텍스트가 `ALL PASS (n)` 또는 `FAIL: <이름들>`.
  - `question.js`:
    - `async loadZone(zone) -> {zone, items}` (`fetch('data/zone'+zone+'.json')`, 캐시)
    - `pickItem(zoneData, rng, wrongNotes: Record<string,number>) -> item` — 오답 노트에 있는 id는 가중치 `B.wrongNoteWeight`.
    - `buildChoices(item, rng, removeCount=0) -> {choices: string[4], answerIndex: number}` — answer + distractors에서 무작위 3개, 섞음. `removeCount`만큼 오답을 `null`로 표시(힌트용).

- [ ] **Step 1: 실패 테스트** `question.test.js`: `buildChoices unique` (보기 4개 서로 다름, answer 정확히 1개, answerIndex가 가리킴), `buildChoices removeCount` (`removeCount=2` → null 2개, 정답은 null 아님), `pickItem weights wrong notes` (시드 고정, 1000회 중 오답노트 항목 비율이 균등보다 확실히 큼), `rng restore` (`rngFromState(r.state())`가 같은 수열).
- [ ] **Step 2:** `preview_start web` → `http://localhost:8000/tests/test.html` 열고 페이지 텍스트 확인 → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 새로고침 → `ALL PASS`.
- [ ] **Step 5:** 커밋 `feat: js core (rng, balance, question)`.

### Task 6: 캐릭터, 아이템, 전투

**Files:** Create `web/js/characters.js`, `web/js/items.js`, `web/js/combat.js`, `web/tests/combat.test.js`, `web/tests/items.test.js`

**Interfaces:**
- Produces:
  - `characters.js`: `CHARACTERS = { adventurer, skeleton, robot }`, 각각 `{id, name /*한국어*/, desc, hpMul, timeMul, hintsPerFloor, revives, comboBonus, comboCap, wrongNoteBonus}`.
    - 모험가: `hpMul 1, timeMul 1, hintsPerFloor 1, revives 0, comboBonus B.comboBonus, comboCap B.comboCap, wrongNoteBonus 1`
    - 스켈레톤: `hpMul 0.67, revives 1 (부활 시 최대체력 50%), comboBonus 0.25, comboCap 3.0`, 힌트 0
    - 로봇: `timeMul 1.5, wrongNoteBonus 2` (오답노트 문제를 맞히면 데미지·경험치 ×2), 힌트 0
  - `items.js`: `ITEMS: Item[]`, `Item = {id, kind:"weapon"|"tool"|"ability", rarity:"common"|"rare", name, desc /*한국어*/, hooks?: {damageMul?(ctx)->number, onWrong?(ctx)->{damage?:number}, onCorrect?(ctx)->void, timeMul?(ctx)->number}, use?(battle)->battle /*tool 전용*/}`. `ctx = {item /*문제*/, combo, player, isWrongNote}`. 종류별 10개 내외, 반드시 포함: 무기 `reading_blade`(type이 reading/kanji_on/kanji_kun이면 damageMul 2), 무기 `combo_gauntlet`(콤보당 추가 공격력); 도구 `eraser`(보기 2개 제거), `skip_scroll`(문제 건너뛰기, 피해 없음), `potion`(체력 회복); 이능력 `half_strike`(오답이어도 적에게 절반 데미지), `yoji_execute`(yoji 정답 시 적 즉사).
  - `rollRewards(rng, {boss:boolean}) -> Item[3]` — 서로 다른 3개, 보스면 최소 1개 rare.
  - `combat.js` (순수, 새 객체 반환):
    - `startBattle(player, enemy, rng) -> Battle` — `Battle = {player, enemy, combo, question:{itemId, choices, answerIndex}|null, log}`
    - `answer(battle, choiceIndex|null /*null=시간초과*/, ctx) -> {battle, result:{correct, damageDealt, damageTaken, killed, died, revived}}`
    - 데미지 = `player.atk × min(1 + combo×comboBonus, comboCap) × Π damageMul × (isWrongNote&&correct ? wrongNoteBonus : 1)`, 반올림.
    - 오답: 콤보 0, `enemy.atk` 만큼 피해, `onWrong` 훅 적용. 체력 0 이하 → 부활 남았으면 `revived`, 아니면 `died`.

- [ ] **Step 1: 실패 테스트:** `correct deals atk damage`, `combo increases damage up to cap`, `wrong resets combo and hurts`, `timeout counts as wrong`, `skeleton revives once then dies`, `robot wrong-note bonus doubles`, `reading_blade doubles reading only`, `half_strike damages on wrong`, `yoji_execute kills`, `rollRewards 3 distinct, boss has rare`.
- [ ] **Step 2:** test.html에 추가 → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** → `ALL PASS`.
- [ ] **Step 5:** 커밋 `feat: characters, items, combat`.

### Task 7: 런 진행, 메타, 저장, 실력 진단

**Files:** Create `web/js/run.js`, `web/js/meta.js`, `web/js/save.js`, `web/js/placement.js`, `web/tests/run.test.js`, `web/tests/save.test.js`, `web/tests/placement.test.js`

**Interfaces:**
- Produces:
  - `run.js`:
    - `newRun(characterId, startZone, meta, seed) -> Run` — `Run = {character, zone, floor /*1..B.floorsPerZone, 마지막이 보스*/, level /*1 + startZone×B.startLevelBonusPerZone*/, exp, gold, player:{hp,maxHp,atk,revivesLeft,hintsLeft}, items: Item id[], battle: Battle|null, rngState, status:"battle"|"reward"|"dead"|"cleared"}`. 메타 해금의 시작 아이템 반영.
    - `gainExp(run, n) -> run` — 레벨업 반복: 최대체력 +hpPerLevel, 공격력 +atkPerLevel, 체력 +hpPerLevel.
    - `afterBattle(run, won) -> run` — 이기면 `status:"reward"`; 지면 `"dead"`.
    - `chooseReward(run, itemId) -> run` — 아이템 추가 후 다음 층. 보스 층 다음 → 다음 구역 1층. 구역 7 보스 다음 → `"cleared"`.
  - `meta.js`: `Meta = {version:1, totalExp, unlockedZones:number[], clearedZones:number[], unlocks:string[], wrongNotes: Record<itemId, number /*남은 정답 필요 횟수*/>, placementDone:boolean}`. `defaultMeta()`, `recordAnswer(meta, itemId, correct)` (오답 → `B.wrongNoteClearAfter`, 정답 → -1, 0이면 삭제), `onZoneCleared(meta, zone)` (다음 구역 해금, 구역 6 클리어 시에만 7 해금), `endRun(meta, run)` (경험치 누적), `META_UNLOCKS` (누적 경험치로 사는 시작 아이템·캐릭터 강화 목록, 빌더가 5개 내외 정함).
  - `save.js`: 키 `jrl.meta.v1`, `jrl.run.v1`. `saveMeta(meta)`, `loadMeta() -> Meta` (없거나 깨졌거나 version≠1 → `defaultMeta()`), `saveRun(run)`, `loadRun() -> Run|null` (깨짐 → null), `clearRun()`. 문제에 답할 때마다, 보상 선택마다 `saveRun`.
  - `placement.js`: `placementPlan() -> zone[]` (구역 0~6 각 3문제), `placementResult(answers: {zone, correct}[]) -> number` — 낮은 구역부터 3문제 중 2개 이상 맞은 구역을 통과로 보고, 처음 실패한 구역 바로 아래까지 해금 (최소 0). 구역 7은 절대 진단으로 열지 않음.

- [ ] **Step 1: 실패 테스트:**
  - run: `start level bonus` (startZone 5 → level 16), `level up stats`, `boss floor advances zone`, `zone7 boss clears run`, `death sets dead`.
  - meta: `wrong note add/clear`, `zone7 unlock only after zone6 cleared`.
  - save: `load corrupt save` (localStorage에 `"{oops"` → `defaultMeta()`, `loadRun()===null`), `version mismatch resets`, `resume mid-battle` (전투 중 run 저장 → 로드 → 같은 hp/enemy.hp/question.itemId).
  - placement: `all correct → 6`, `fail at zone 3 → 2`, `fail at zone 0 → 0`, `never 7`.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** 구현. 테스트는 각자 localStorage 키를 정리한다.
- [ ] **Step 4:** → `ALL PASS`.
- [ ] **Step 5:** 커밋 `feat: run, meta, save, placement`.

### Task 8: 화면(UI)과 연결

**Files:** Create `web/index.html`, `web/css/style.css`, `web/js/main.js`, `web/js/ui/title.js`, `web/js/ui/placement.js`, `web/js/ui/select.js`, `web/js/ui/battle.js`, `web/js/ui/reward.js`, `web/js/ui/result.js`, `web/js/ui/credits.js`, `web/js/ui/meta_shop.js`

**Interfaces:**
- Consumes: Task 5~7 전부.
- Produces: 각 `ui/*.js`는 `render(root: HTMLElement, state, actions) -> void` 하나만 export. `main.js`가 `go(screenName, payload)`로 전환.

화면 흐름 (모든 텍스트 한국어):
- **타이틀**: 이어하기(저장된 런 있을 때), 새 게임, 영구 강화, 크레딧. 첫 방문이면 새 게임 → 실력 진단.
- **실력 진단**: Task 7 plan대로 21문제, 결과 화면에 "구역 N까지 열렸습니다".
- **캐릭터·구역 선택**: 3캐릭터 카드(이모지 ⚔️💀🤖 + 설명), 해금된 구역 중 시작 구역. 구역 6·7 옆에 "한자검정 범위는 근사치" 표시.
- **전투**: 상단 플레이어/적 체력바, 콤보, 구역·층. 가운데 문제(유형 라벨: 읽기/쓰기/음독/훈독/사자성어/가나; writing은 hint 함께), 보기 4버튼 + 키보드 1–4. 제한시간 바(`B.timeLimitSec(zone) × character.timeMul × 아이템 timeMul`). 도구 사용 버튼, 힌트 버튼(남은 수). 답한 뒤 0.8초 정답 표시 + 해설(answer, gloss) 후 다음 문제. 새로고침 복귀 시 타이머 새로 시작.
- **보상**: 카드 3장(종류 아이콘 🗡️🧪✨, 희귀 테두리), 하나 선택.
- **결과**: 사망/클리어, 도달 구역·층, 얻은 경험치, 이번 판 틀린 문제 목록(정답·gloss).
- **영구 강화**: `META_UNLOCKS` 구매.
- **크레딧**: Global Constraints의 출처·라이선스 문구.
- 그래픽: 이모지 + CSS. 모바일 폭 375px에서 보기 버튼이 한 손으로 눌릴 것.

- [ ] **Step 1:** 구현.
- [ ] **Step 2: 브라우저로 직접 확인** (`preview_start web`, `http://localhost:8000/`):
  - 첫 방문 → 진단 → 선택 → 전투에서 정답·오답 각각 눌러 체력·콤보 변화 확인.
  - 적 처치 → 보상 3개 → 선택 → 다음 층.
  - 전투 중 새로고침 → 이어하기로 같은 상태 복귀.
  - 사망 → 결과 화면에 틀린 문제 표시.
  - `resize_window mobile`로 375px 확인 후 `desktop`으로 되돌리기.
  - 콘솔 에러 없음 (`read_console_messages onlyErrors`).
- [ ] **Step 3:** `tests/test.html` 여전히 `ALL PASS`.
- [ ] **Step 4:** 커밋 `feat: ui screens`.

### Task 9: 게시

**Files:** 변경 없음 (배포만)

- [ ] **Step 1:** `Artifact` quickstart (intent "other") 후 `web/index.html`을 `file_path`로, `web/css`, `web/js/**`, `web/data/*.json`을 `files`로 게시 (tests 제외). 아이콘 "game".
- [ ] **Step 2:** 게시된 링크를 열어 데이터 로드·전투 1회 확인.
- [ ] **Step 3:** 사용자에게 링크 전달 (비공개 상태, 공유는 사용자가 결정).
