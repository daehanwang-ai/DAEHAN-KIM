# SEMEX · Voz del Colaborador

임직원이 총무성 서비스(기숙사·식당·통근버스·노무)에 VOC를 남기고 담당자가 회신하는 앱입니다.
Android 앱과 웹 버전(iPhone·Android·PC)이 같은 Firebase 데이터를 사용합니다.

## 구성

| 폴더·파일 | 내용 |
| --- | --- |
| `app/` | Android 앱 (Kotlin, Jetpack Compose) |
| `web/` | 웹 버전. 빌드 과정이 없으며 파일 그대로 배포됩니다 |
| `functions/` | 푸시 알림 서버 (Firebase Blaze 요금제 필요) |
| `firestore.rules` | 권한 규칙. 권한 판단은 모두 여기서 이루어집니다 |
| `deploy/desplegar.sh` | 규칙·로그인·웹·푸시·서명 키를 한 번에 배포 |
| `tests/`, `firestore.test.js` | 자동 테스트 |

## 배포

1. **웹·규칙·푸시**: Firebase 콘솔의 Cloud Shell에서 저장소를 내려받아 `bash deploy/desplegar.sh`를 실행합니다. 여러 번 실행해도 됩니다.
2. **Android APK**: `main`에 반영되면 GitHub Actions의 `Build SEMEX APK`가 서명된 APK를 만듭니다. GitHub Secret `SEMEX_RELEASE`가 필요하며, 1번 스크립트가 등록할 값을 만들어 줍니다.

서명 키가 바뀌면 직원 휴대폰에서 업데이트가 거부됩니다. `SEMEX_RELEASE.txt`는 안전한 곳에 따로 보관하십시오.

## 테스트

푸시할 때마다 GitHub Actions의 `Pruebas SEMEX`가 전체를 검사합니다. 개별 실행은 `tests/`에서 `npm ci` 후 다음과 같습니다.

```
npm run reglas          # 권한 규칙 (Java 필요)
npm run web:logica      # 웹 로직
npm run web:navegador   # 브라우저 전체 시나리오 (Java, Chrome 필요)
npm run despliegue      # 배포 스크립트
```

## 수정할 때 주의할 점

- AI Studio에서 작업하기 전에 GitHub 변경분을 먼저 **Pull** 합니다. Pull 없이 Push하면 이 저장소의 파일이 지워질 수 있습니다.
- Firestore 데이터 구조를 바꾸면 `firestore.rules`, Android의 `data/`, 웹의 `web/js/backend.js`를 함께 고칩니다.
- `app/google-services.json`, 서명 키, `web/firebase-config.json`은 저장소에 올리지 않습니다.
