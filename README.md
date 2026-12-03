# 유뷤무환 리듬 마스터 · Android APK v6.0

`@유뷤무환11` 채널 곡 33개로 만든 4레인 리듬 게임을 안드로이드 WebView 앱으로 감쌌습니다.
**인터넷 없이 100% 오프라인**으로 실행되고, 계정·기록·자작곡·랭킹까지 전부 기기 안에 저장됩니다.

## 받는 방법

1. Releases 탭에서 최신 `ubimuhwan-rhythm-v6.0.apk`를 내려받습니다.
   <https://github.com/jwpark12130-cloud/-/releases/latest>
2. 휴대폰에서 파일을 열고, "출처를 알 수 없는 앱 설치"를 이 앱에만 허용해 설치합니다.
   (v4.0이 이미 설치되어 있으면 지우지 않고 그대로 업데이트됩니다 — 같은 키로 signed)

## v6.0 기능

- **33곡 · 33챠트**: 멜로디 / 가사 모드, EASY·NORMAL·DIFFICULT·CRAZY 4난이도
- **보스전 1~10 스테이지**: 보스가 들려주는 콜앤리스폰스를 그대로 따라 치는 턴제 배틀
- **출석 선물**: 7일 사이클, 하루 한 번
- **노트 스킨 뽑기**: 1회 / 10회 / 하루 1회 무료, 중복 +30보석
- **자작곡 스튜디오**: 가사·스타일로 곡을 합성(WAV)해 듣기·플레이·다운로드·공유, 플레이리스트
- **곡별 랭킹 / 전체 랭킹**: 내 기록 + AI 라이벌 10명
- **방 대전**: 친선(2) · 협동(2) · 2대2(4) · 4대4(8), 6자리 코드, AI 봇 채우기, 자동 결과
- **2분 스트레스 해소 모드**, 게임 설정(속도·싱크·볼륨·노트 크기·레인 가이드)
- **로컬 계정 여러 개**: 닉네임 + 4자리 PIN, 프로필마다 기록 분리

서버가 없으므로 다음은 오프라인 앱에서 동작하지 않습니다(정상): 다른 사람과의 실시간 랭킹 공유,
쿠폰·관리자 코드 등록. 자작곡 "공유"는 이 기기 안의 공유 목록에 저장됩니다.

## 구조

```
app/src/main/assets/
  index.html        화면 뼈대 (offline_api.js → songs.js → v6.js → hub.js 순서로 로드)
  offline_api.js    없어진 서버를 대신하는 계층: fetch('api/...')를 localStorage로 응답
  app.js            게임 엔진 (판정·노트·보스·결과)
  v6.js             v6 기능 (출석·뽑기·스튜디오·플레이리스트·스트레스)
  hub.js            인트로/로그인/홈/랭킹/방/업로드 셸
  songs.js          곡 목록
  style.css         스타일
  audio/*.m4a       33곡 원음
  charts/*.js       33곡 챠트
app/src/main/java/com/ubimuhwan/rhythm/MainActivity.java   전체화면 WebView
ci/build-apk.yml    GitHub Actions 워크플로 (아래 설치 안내 참고)
```

`offline_api.js`가 처리하는 API: `load`, `register`, `login`, `logout`, `me`, `save`, `score`,
`leaderboard`, `song_leaderboard/<곡>`, `custom_songs`, `room/create|join|<code>|select_song|bots|start|score|leave`,
`redeem`(오프라인 안내만). 계정·세션·설정·최고기록·진행도·공유곡·방 상태는 모두
`localStorage`의 `rhythm.offline.v1` 한 곳에 들어갑니다.

> 공개 저장소에는 서버 코드(`app.py`), DB, 관리자 패널, 쿠폰/관리자 시크릿과 해시를 넣지 않습니다.
> 이 APK의 자산에는 관리자 화면이 제거되어 있고, `api/redeem`은 오프라인 응답만 돌려줍니다.

## 빌드

JDK 17 + Android SDK 34 + Gradle 8.7이 필요합니다.

```
gradle assembleDebug
# 결과: app/build/outputs/apk/debug/app-debug.apk
```

릴리스 빌드는 디버그 키로 서명합니다. CI에서는 `$HOME/.android/debug.keystore`를 만들고
`DEBUG_KEYSTORE` 환경변수로 넘깁니다(`app/build.gradle` 참고).

## GitHub Actions 켜기 (한 번만)

Pickle의 GitHub 연결(앱 토큰)에는 `workflows` 권한이 없어서 `.github/workflows/`에 파일을
직접 올릴 수 없습니다. 대신 GitHub 웹에서 한 번만 옮겨 주세요.

1. 이 저장소에서 `ci/build-apk.yml`을 엽니다.
2. 오른쪽 위 연필(Edit) → 전체 선택/복사.
3. <https://github.com/jwpark12130-cloud/-/new/main/.github/workflows> 에서 파일 이름을
   `build-apk.yml`로 하고 붙여넣은 뒤 Commit.

그 다음부터는 push 할 때마다 APK가 자동으로 빌드되고 Releases(v6.0)에 올라갑니다.

## 설정

- `applicationId` `com.ubimuhwan.rhythm`, `versionName` 6.0, `versionCode` 2, `minSdk` 24 (Android 7.0+), `targetSdk` 34
- 화면은 세로 고정, 상태바/내비바 숨김, 화면 꺼짐 방지, `largeHeap` 사용
- WebView: JS / DOM storage / file 접근 / 미디어 자동재생 / 파일 선택 허용, 뒤로가기 처리
