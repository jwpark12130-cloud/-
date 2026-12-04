# Uvimmuwan beat · Android APK v7.1

`@유뷤무환11` 채널 곡 33개에 **AI 오리지널 피아노 12곡**을 더한 4레인 리듬 게임을 안드로이드 WebView 앱으로 감쌌습니다.
**인터넷 없이 100% 오프라인**으로 실행되고, 계정·기록·캐릭터·칭호·자작곡까지 전부 기기 안에 저장됩니다.

## 받는 방법

1. Releases 탭에서 최신 `ubimuhwan-rhythm-v7.1.apk`를 내려받습니다.
   <https://github.com/jwpark12130-cloud/-/releases/latest>
2. 휴대폰에서 파일을 열고, "출처를 알 수 없는 앱 설치"를 이 앱에만 허용해 설치합니다.
   (v4.0·v6.0이 이미 설치되어 있으면 지우지 않고 그대로 업데이트됩니다 — 같은 키로 signed)

## v7.1 기능

- **46곡**: 채널 원곡 33곡 + **AI 오리지널 피아노 12곡** + **NEON GALAXY / SYSTEM OVERDRIVE**(별빛 계단, 새벽의 왈츠, 유리정원, 혜성의 길, 달의 뒷면, 첫눈 오는 밤, 파도와 피아노, 시간의 서랍, 은하수 자장가, 불꽃 놀이, 겨울 편지, 마지막 앙코르) · NEON GALAXY는 4난이도 × 멜로디/가사 차트 + 퍼펙트 칭호
- **10 캐릭터 (남 5 · 여 5)**: 강시우 · 윤서진 · 한도윤 · 서하린 · 백현우 · 정유나 · 최태양 · 임채원 · 박지호 · 송아라 — 각자 다른 얼굴·헤어·교복/한복·오라의 애니메이션풍 일러스트, 첫 실행 시 2명 스타터 선택, 보스 스테이지 클리어로 해금
- **캐릭터 능력 Lv.1~10 + 각성**: 캐릭터마다 고유 능력(퍼펙트 존·콤보 배율·보스 피해·미스 실드·보석 수집·롱노트·그레이트 존·각성 수집·가디언·올라운드)이 있고, 레벨마다 수치가 실제 게임에 적용됩니다. 강화 비용 Lv.1~3 100💎 · Lv.4~6 200💎 · Lv.7~9 500💎
- **각성(✦)**: Lv.10 달성 후 각성 토큰 100개로 각성 — 전용 오라와 최종 능력 강화. 곡을 끝낼 때마다 토큰 +10, 상점에서 100토큰/10💎 (주 3회, 주간 초기화)
- **움직이는 캐릭터 포즈**: 대기 시 호흡·좌우 스웨이, 노트를 칠 때 스트라이크/댄스 포즈, 보스 콜·공격 시 공격 포즈
- **채팅**: 텍스트메시지 스타일 말풍선(내 메시지 오른쪽 정렬) · 전체 로비 + 방 채팅 · 3초 폴링 · 오프라인에서는 AI 라이벌이 답장
- **캐릭터별 타격 이펙트**: 노트를 칠 때마다 캐릭터 고유 이펙트(꽃잎·번개·픽셀·유리조각·궤도·별가루·블랙홀·프리즘·네온·왕관)
- **플레이 전 캐릭터 선택** · **한복 스킨** · **히든 스킨**
- **보스전 STAGE 1~11**: 보스 캐릭터가 자기 고유 노트 스킨으로 콜을 연주하고 플레이어가 같은 비트로 응답(더블 비트). 플레이 중 보스 대사·턴 배너 없이 노트만, 승리 메시지만 표시. STAGE 11 FINAL은 10명 보스 총공격
- **뽑기 확장**: 노트 스킨 29종(캐릭터 10 + 태극 문양 포함) · 한복 스킨 10종 · 보스 노트 모양 10종 (1회 100💎 / 10회 1,000💎 / 하루 1회 무료, 중복 +30💎)
- **칭호 62종**: 스테이지·곡·모드 PERFECT GAME 달성 시 획득, 전부 모으면 히든 스킨 자동 해금
- **Uvimun 코드**: 코드 등록에 `Uvimun` 입력 → 보석 무한(∞) · 각성 토큰 9,999 · 모든 캐릭터/스킨/보스 노트/칭호/보스 해금 (오프라인에서도 동작)
- **로그인 유지**: 앱을 껐다 켜도 마지막 계정으로 자동 복원
- **이벤트**: 오프라인 앱에는 v7 오픈 기념 상시 이벤트가 들어 있고, 계정별로 1회 수령
- **기존 기능 유지**: 보스 콜앤리스폰스, 출석 선물, 자작곡 스튜디오, 곡별·전체 랭킹, 방 대전(친선·협동·2대2·4대4), 2분 스트레스 해소, 게임 설정

## 구조

```
app/src/main/assets/
  index.html        화면 뼈대 (offline_api.js → songs.js → v6.js → hub.js → v7.js 순서로 로드)
  offline_api.js    없어진 서버를 대신하는 계층: fetch('api/...')를 localStorage로 응답
  app.js            게임 엔진 (판정·노트·보스·결과 + v7 훅)
  v6.js             v6 기능 (출석·뽑기·스튜디오·플레이리스트·스트레스)
  v7.js             10 캐릭터 SVG · 능력/레벨/각성 · 보스 연출 · 뽑기 확장 · 칭호 · Uvimun · 이벤트
  hub.js            인트로/로그인/홈/랭킹/방/업로드 셸
  songs.js          45곡 목록
  style.css         스타일
  audio/*.m4a       46곡 원음 (피아노 12곡 + NEON GALAXY 포함)
  charts/*.js       46곡 챠트
app/src/main/java/com/ubimuhwan/rhythm/MainActivity.java   전체화면 WebView
ci/build-apk.yml    GitHub Actions 워크플로
```

`offline_api.js`가 처리하는 API: `load`, `register`, `login`, `logout`, `me`, `save`, `score`,
`leaderboard`, `song_leaderboard/<곡>`, `custom_songs`, `events`, `event/claim`, `tokens/info`, `tokens/buy`, `chat`,
`room/create|join|<code>|select_song|bots|start|score|leave`, `redeem`(오프라인 안내만).
계정·세션·설정·최고기록·진행도·공유곡·방 상태·이벤트 수령은 모두
`localStorage`의 `rhythm.offline.v1` 한 곳에 들어갑니다.

> 공개 저장소에는 서버 코드(`app.py`), DB, 쿠폰/관리자 시크릿을 넣지 않습니다.
> `api/redeem`은 오프라인에서 쿠폰을 검증하지 않으며, 관리자 API는 403을 돌려줍니다.

## 빌드

JDK 17 + Android SDK 34 + Gradle 8.7이 필요합니다.

```
gradle assembleDebug
# 결과: app/build/outputs/apk/debug/app-debug.apk
```

릴리스 빌드는 디버그 키로 서명합니다. CI에서는 `$HOME/.android/debug.keystore`를 만들고
`DEBUG_KEYSTORE` 환경변수로 넘깁니다(`app/build.gradle` 참고).

## 설정

- `applicationId` `com.ubimuhwan.rhythm`, `app_name` **Uvimmuwan beat**, `versionName` 7.1, `versionCode` 4, `minSdk` 24 (Android 7.0+), `targetSdk` 34
- 화면은 세로 고정, 상태바/내비바 숨김, 화면 꺼짐 방지, `largeHeap` 사용
- WebView: JS / DOM storage / file 접근 / 미디어 자동재생 / 파일 선택 허용, 뒤로가기 처리
