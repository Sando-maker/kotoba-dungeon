# コトバ・ダンジョン (코토바 던전)

일본어 문제를 맞히며 던전을 내려가는 브라우저 로그라이크 게임입니다.
JLPT N5부터 한자검정 1급 수준까지 8개 구역(0~7)으로 이어지며, 문제는 모두 사전 데이터(JMdict·KANJIDIC2)에서 자동으로 만들었습니다.

- 정답을 맞히면 적에게 피해를 주고 경험치를 얻습니다. 틀리거나 시간이 다 되면 피해를 입습니다.
- 적을 쓰러뜨리면 무기·도구·이능력 중 하나를 고르고, 다음 층으로 내려가며 체력이 조금 회복됩니다.
- 각 구역의 5층은 보스층입니다. 보스를 쓰러뜨리면 다음 구역이 열립니다.
- 캐릭터는 8명(전사·궁수·마법사·도적·해적·스켈레톤·안드로이드·슬라임)이고 각자 플레이 방식이 다릅니다.
- 스켈레톤·슬라임·안드로이드는 한 판 안에서 Lv 6과 Lv 12에 진화해 모습과 능력이 바뀝니다(단계는 레벨로 계산해 저장 데이터는 그대로).
- 무기에는 잠재능력(레어·에픽·유니크·레전드리, 3줄)이 붙을 수 있고, 상인의 각성석으로 다시 뽑을 수 있습니다.
- 난이도는 보통·어려움·지옥 세 가지입니다. 어려울수록 적의 공격이 세지고 제한 시간·층 사이 회복이 줄며 상인 가격이 오르고, 방벽·회피·방패는 공격의 일부만 막으며 부활 회복량이 줄지만, 영구 포인트를 ×1.5 / ×2.5 더 받습니다. 타이틀에 난이도별 최고 기록이 표시됩니다.
- 틀린 문제는 오답노트에 올라가 다음 판에서 더 자주 나옵니다.
- 진행 상황은 브라우저(localStorage)에 저장됩니다. 서버·가입은 필요 없습니다.

## 로컬에서 플레이하기

정적 파일만으로 돌아갑니다. ES 모듈과 `fetch`를 쓰므로 `file://`로 열면 안 되고, 간단한 웹 서버가 필요합니다.

```sh
py -m http.server 8000 --directory web
```

브라우저에서 <http://localhost:8000/> 을 엽니다. 조작: 보기 클릭 또는 숫자키 `1`~`4`, 힌트 `H`, 계속 `Enter`.

`web/` 폴더를 그대로 아무 정적 호스팅(GitHub Pages 등)에 올려도 됩니다.

## 문제 데이터 다시 만들기

`web/data/zone*.json`은 저장소에 포함되어 있으므로 보통은 다시 만들 필요가 없습니다. 다시 만들려면 (Python 3.12, 표준 라이브러리만 사용):

```powershell
# 1. 원본 데이터 내려받기 (raw/ 에 저장, git에는 올리지 않음)
powershell -ExecutionPolicy Bypass -File tools/fetch_raw.ps1
# 2. 문제 데이터 생성 → web/data/zone0.json ~ zone7.json
py -X utf8 -m tools.build_data
# 3. 생성 결과 검사 (정답·오답 보기 점검)
py -X utf8 -m tools.audit_data
```

## 테스트

- Python (데이터 도구): `py -m unittest discover -s tools/tests -t . -v`
- JavaScript (게임 로직): 웹 서버를 띄운 뒤 <http://localhost:8000/tests/test.html> 을 엽니다. 모두 통과하면 `ALL PASS (n)`이 표시됩니다.
  헤드리스로 돌리려면 (Edge 예시):

  ```powershell
  & "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --virtual-time-budget=10000 --dump-dom http://localhost:8000/tests/test.html
  ```

- 화면 확인용 디버그 모드: `http://localhost:8000/?debug=battle` (그 밖에 `title`, `select`, `placement`, `reward`, `result`, `credits`, `meta_shop`, `merchant`, `slots`, `awaken`; `&zone=0~7`, `&fb=right|wrong|timeout`). 디버그 모드는 저장하지 않습니다.
  - 스프라이트 갤러리: `?debug=sprites` (`&scale=1~8` 확대 배율, `&only=이름,이름` 일부만 표시).
  - 전투 효과 재생: `?debug=battle&fx=<correct|combo|kill|wrong|timeout|levelup|revive|boss>` (`&freeze=<ms>` 시작 후 해당 시점에 멈춤, `&motion=reduce` 동작 줄이기 강제).
  - 결과 화면: `?debug=result` (`&status=cleared`면 클리어 화면, 기본은 사망 화면).
  - 상인: `?debug=merchant` (`&char=rogue`면 할인 가격, `&gold=<n>` 보유 골드).
  - 슬롯 머신: `?debug=slots` (`&spin=<그림,그림,그림>`으로 그 결과를 마지막 스핀으로 표시, 예: `&spin=guardian,guardian,guardian` 잭팟; 그림은 `cherry|bell|diamond|star|seven|guardian`).
  - 권능: `?debug=battle&power=<id>[,<id>]` (가진 권능, 바로 사용 가능; `&use=<id>` 한 번 발동, `&hold=1&motion=reduce` 발동 연출을 멈춘 채로 표시).
  - 보상의 전설 카드: `?debug=reward&legendary=<id>` (`&confirm=1` 장착 교체 확인 상태).
  - 캐릭터 선택: `?debug=select` (`&char=<id>` 선택된 캐릭터, `&diff=normal|hard|hell` 선택된 난이도).
  - 난이도: `battle`·`result`·`merchant` 등에 `&diff=hard|hell`을 붙이면 그 난이도의 판으로 표시합니다(전투 HUD 배지, 결과 화면 배율).
  - 무기 잠재: `&potential=<rare|epic|unique|legendary>` (`&res=1`이면 삼중 공명)을 `battle`·`merchant`·`reward`에 붙이면 장착 무기(상인은 진열 무기도, 보상은 첫 카드 무기)가 그 등급의 잠재를 가집니다. 예: `?debug=reward&potential=epic&confirm=1` (잠재가 사라진다는 교체 확인).
  - 각성석: `?debug=awaken` (`&result=gradeup|resonance|plain` 마지막 각성 결과를 그대로 표시, `&anim=1` 그 연출 재생, `&motion=reduce`; 아무것도 굴리거나 저장하지 않음).
  - 그리스 권능: `?debug=battle&power=<id>` — 아테나의 방패는 다음 공격을 막을 차례, 프로메테우스의 불은 화상 2겹으로 시작하고, 하데스의 계약은 `&fb=wrong`이면 체력 1에서 쓰러집니다. `&petrify=<n>` 적이 석화된 채 시작, `&use=pandora_box&outcome=<kill|heal|gold|curse>` 판도라 결과 지정, `&fb=right|wrong` + `&hold=1&motion=reduce` 답 연출(벼락·질풍·방패·화상)을 멈춘 채로 표시.

## 라이선스

- **문제 데이터** (`web/data/*.json`): JMdict·KANJIDIC2(© EDRDG, CC BY-SA 4.0)와 JLPT 단어 목록(Jonathan Waller의 JLPT Resources, CC BY → stephenmk/yomitan-jlpt-vocab, CC BY-SA 4.0)을 가공·변형하여 만든 2차 저작물로, **CC BY-SA 4.0**으로 배포합니다. 자세한 출처와 변경 내용은 [`web/data/LICENSE.txt`](web/data/LICENSE.txt)에 있습니다. 원본 데이터 기준일: 2026-11-26.
- 게임 안의 **크레딧** 화면에도 같은 출처가 표시됩니다.
- JLPT 공식 단어 목록은 존재하지 않으며, 구역 구분(JLPT 급수, 한자검정 급수)은 근사치입니다.
