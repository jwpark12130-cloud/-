# 유뷤무환 리듬 게임 · Android APK

`downloads/ubimuhwan_rhythm_game.html` (단일 HTML 파일, 곡 30여 개 수록)을 그대로 감싼
안드로이드 WebView 앱입니다. 인터넷 없이도 실행됩니다.

## 받는 방법

1. Releases 탭에서 최신 `ubimuhwan-rhythm-v4.0.apk`를 내려받습니다.
   <https://github.com/jwpark12130-cloud/-/releases/latest>
2. 휴대폰에서 파일을 열고, "출처를 알 수 없는 앱 설치"를 이 앱에만 허용해 설치합니다.

## 구조

```
app/src/main/assets/index.html      게임 본체 (원본 HTML 그대로)
app/src/main/java/.../MainActivity.java   전체화면 WebView (JS/DOM storage/오디오 허용)
ci/build-apk.yml                    GitHub Actions 워크플로 (아래 설치 안내 참고)
```

## GitHub Actions 켜기 (한 번만)

Pickle의 GitHub 연결(앱 토큰)에는 `workflows` 권한이 없어서 `.github/workflows/`에 파일을
직접 올릴 수 없습니다. 대신 GitHub 웹에서 한 번만 옮겨 주세요.

1. 이 저장소에서 `ci/build-apk.yml`을 엽니다.
2. 오른쪽 위 연필(Edit) → 전체 선택/복사.
3. <https://github.com/jwpark12130-cloud/-/new/main/.github/workflows> 에서 파일 이름을
   `build-apk.yml`로 하고 붙여넣은 뒤 Commit.

그 다음부터는 push 할 때마다 APK가 자동으로 빌드되고 Releases(v4.0)에 올라갑니다.
`Actions` 탭에서 `Build APK` → `Run workflow`로 직접 돌릴 수도 있습니다.

## 빌드

GitHub Actions가 `main`에 push 될 때마다 자동으로 `assembleDebug`를 돌립니다.
로컬에서 빌드하려면 JDK 17 + Android SDK 34가 필요합니다.

```
gradle assembleDebug
# 결과: app/build/outputs/apk/debug/app-debug.apk
```

## 설정

- `applicationId` `com.ubimuhwan.rhythm`, `versionName` 4.0, `minSdk` 24 (Android 7.0+), `targetSdk` 34
- 화면은 세로 고정, 상태바/내비바 숨김, 화면 꺼짐 방지, `largeHeap` 사용
