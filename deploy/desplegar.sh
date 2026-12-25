#!/usr/bin/env bash
# Publica SEMEX en Firebase: reglas, inicio de sesión, versión web, notificaciones y llave de firma de Android.
# Se ejecuta en Google Cloud Shell con la cuenta propietaria y se puede repetir las veces que haga falta.
# Los mensajes están en coreano porque los lee el propietario del proyecto. Pruebas: tests/deploy/desplegar.test.js
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=gen-lang-client-0968735728
PACKAGE=com.aistudio.bluefactoryvoc.kvrnxd
SITE="https://$PROJECT.firebaseapp.com"
IDENTITY="https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT"
KEY_DIR="$HOME/semex-release"
export GOOGLE_CLOUD_QUOTA_PROJECT=$PROJECT

step() { printf '\n\033[1;34m▶ %s\033[0m\n' "$1"; }
ok() { printf '  \033[32m✔\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
stop() { printf '\n\033[31m✖ %s\033[0m\n' "$1"; exit 1; }

firebase() { npx --yes firebase-tools@16.0.1 "$@" --project "$PROJECT"; }
# Lee JSON por la entrada y muestra el resultado de una expresión de JavaScript sobre él (r)
json() { node -e 'const r = JSON.parse(require("fs").readFileSync(0)); const v = Function("r", "return " + process.argv[1])(r); if (v !== undefined) console.log(v)' "$1"; }
google() {
  curl -fsS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: $PROJECT" \
    -H "Content-Type: application/json" "$@"
}

# ----------------------------------------------------------------------------------------------------
step "1/6 프로젝트 확인"
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" && nvm install 24 >/dev/null || stop "Node 22 이상이 필요합니다. 'nvm install 24' 실행 후 다시 시도해 주십시오."
fi
gcloud config set project "$PROJECT" >/dev/null 2>&1
gcloud services enable cloudresourcemanager.googleapis.com cloudbilling.googleapis.com firebase.googleapis.com \
  firebaserules.googleapis.com firestore.googleapis.com identitytoolkit.googleapis.com firebasehosting.googleapis.com \
  fcm.googleapis.com --project "$PROJECT" ||
  stop "Firebase 프로젝트에 접근할 수 없습니다. Cloud Shell 오른쪽 위 계정이 프로젝트 소유자 계정인지 확인해 주십시오."
if ! apps=$(firebase apps:list ANDROID --json); then
  warn "Firebase 로그인이 필요합니다. 아래 안내에 따라 주소를 열고 코드를 붙여 넣어 주십시오."
  firebase login --no-localhost
  apps=$(firebase apps:list ANDROID --json) || stop "Firebase에 로그인하지 못했습니다."
fi
ANDROID_APP=$(json "r.result.find((app) => app.packageName === '$PACKAGE')?.appId" <<<"$apps")
[ -n "$ANDROID_APP" ] || stop "Firebase 프로젝트에 Android 앱($PACKAGE)이 없습니다."
ok "$PROJECT"

# ----------------------------------------------------------------------------------------------------
step "2/6 보안 규칙 배포"
firebase deploy --only firestore --non-interactive || stop "보안 규칙을 배포하지 못했습니다. 이후 단계는 진행하지 않았습니다."
ok "보안 규칙 적용 완료"

# ----------------------------------------------------------------------------------------------------
step "3/6 로그인 설정"
domains=$(google "$IDENTITY/config" | json "JSON.stringify([...new Set([...(r.authorizedDomains ?? []), '$PROJECT.firebaseapp.com', '$PROJECT.web.app'])])") ||
  stop "로그인 설정을 읽지 못했습니다. Firebase 콘솔에서 Authentication을 한 번 열어 시작한 뒤 다시 실행해 주십시오."
google -X PATCH "$IDENTITY/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired,authorizedDomains" \
  -d "{\"signIn\":{\"email\":{\"enabled\":true,\"passwordRequired\":true}},\"authorizedDomains\":$domains}" >/dev/null ||
  stop "이메일 로그인을 켜지 못했습니다."
ok "이메일·비밀번호 로그인 사용"
if [ "$(google "$IDENTITY/defaultSupportedIdpConfigs/google.com" | json 'r.enabled === true')" = true ]; then
  ok "Google 로그인 사용"
else
  warn "Google 로그인이 꺼져 있습니다. Firebase 콘솔 > Authentication > 로그인 방법에서 Google을 사용 설정해 주십시오."
fi

# ----------------------------------------------------------------------------------------------------
step "4/6 웹 버전 배포"
# El sitio va antes que la app web: sin él, el CLI preguntaría un nombre
if [ "$(firebase hosting:sites:list --json | json "r.result.sites.some((site) => site.name.endsWith('/$PROJECT'))")" != true ]; then
  firebase hosting:sites:create "$PROJECT" --non-interactive >/dev/null || stop "웹 주소를 만들지 못했습니다."
fi
WEB_APP=$(firebase apps:list WEB --json | json 'r.result[0]?.appId')
[ -n "$WEB_APP" ] || WEB_APP=$(firebase apps:create WEB "SEMEX Web" --non-interactive --json | json 'r.result.appId')
firebase apps:sdkconfig WEB "$WEB_APP" --json |
  json 'JSON.stringify((({ projectId, appId, apiKey, authDomain }) => ({ projectId, appId, apiKey, authDomain }))(r.result.sdkConfig))' > web/firebase-config.json
firebase deploy --only hosting --non-interactive || stop "웹 버전을 배포하지 못했습니다."
curl -fsS "$SITE/firebase-config.json" | grep -q apiKey || stop "웹 버전이 열리지 않습니다: $SITE"
ok "$SITE"

# ----------------------------------------------------------------------------------------------------
step "5/6 푸시 알림 서버 배포"
if [ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)')" = True ]; then
  gcloud services enable cloudfunctions.googleapis.com run.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
    cloudbuild.googleapis.com artifactregistry.googleapis.com compute.googleapis.com --project "$PROJECT" ||
    warn "푸시 알림에 필요한 서비스 일부를 켜지 못했습니다."
  project_number=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
  # Lo mínimo para compilar la función, recibir los eventos de Firestore y enviar notificaciones
  for role in cloudbuild.builds.builder eventarc.eventReceiver run.invoker firebasecloudmessaging.admin; do
    gcloud projects add-iam-policy-binding "$PROJECT" --role="roles/$role" --condition=None --quiet \
      --member="serviceAccount:$project_number-compute@developer.gserviceaccount.com" >/dev/null || warn "권한을 추가하지 못했습니다: $role"
  done
  npm ci --prefix functions --no-audit --no-fund >/dev/null
  for attempt in 1 2 3; do
    if firebase deploy --only functions --force --non-interactive; then
      ok "푸시 알림 서버 작동"
      break
    elif [ "$attempt" = 3 ]; then
      warn "푸시 알림만 배포되지 않았습니다. 10분 뒤 같은 명령을 다시 실행해 주십시오. 나머지 기능은 정상입니다."
    else
      warn "처음 켤 때는 Google 권한 적용에 시간이 걸립니다. 2분 뒤 다시 시도합니다."
      sleep 120
    fi
  done
else
  warn "Blaze 요금제가 아니어서 푸시 알림은 건너뛰었습니다. 요금제를 바꾼 뒤 같은 명령을 다시 실행하면 켜집니다."
fi

# ----------------------------------------------------------------------------------------------------
step "6/6 Android 배포용 서명 키"
if [ ! -f "$KEY_DIR/semex-release.p12" ]; then
  read -r -p "  GitHub에 SEMEX_RELEASE를 이미 등록하셨습니까? 처음이면 Enter, 등록했다면 y: " answer || answer=
  [ "${answer,,}" = y ] || bash deploy/crear-llave.sh "$KEY_DIR"
fi
if [ -f "$KEY_DIR/semex-release.p12" ]; then
  registered=$(firebase apps:android:sha:list "$ANDROID_APP" --json | json "r.result.map((sha) => sha.shaHash.toLowerCase()).join(' ')")
  for kind in sha256 sha1; do
    print=$(openssl x509 -in "$KEY_DIR/certificado.pem" -noout -fingerprint "-$kind" | cut -d= -f2 | tr -d : | tr A-F a-f)
    [[ " $registered " == *" $print "* ]] || firebase apps:android:sha:create "$ANDROID_APP" "$print" >/dev/null ||
      stop "서명 키를 Firebase에 등록하지 못했습니다. 이 단계가 없으면 앱에서 Google 로그인이 되지 않습니다."
  done
  # La configuración debe incluir la llave recién registrada (SHA-1); sin eso no se podría entrar con Google
  for _ in 1 2 3 4 5 6; do
    firebase apps:sdkconfig ANDROID "$ANDROID_APP" --json | json 'r.result.fileContents' > "$KEY_DIR/google-services.json"
    grep -q "$print" "$KEY_DIR/google-services.json" && break
    sleep 10
  done
  (umask 077 && cd "$KEY_DIR" && tar -czf - semex-release.p12 clave.txt google-services.json | base64 -w0 > SEMEX_RELEASE.txt)
  ok "GitHub에 등록할 파일: $KEY_DIR/SEMEX_RELEASE.txt"
  cloudshell download "$KEY_DIR/SEMEX_RELEASE.txt" 2>/dev/null || warn "자동 다운로드가 안 되면 Cloud Shell 메뉴의 '다운로드'에서 위 경로를 입력해 주십시오."
else
  ok "기존 GitHub 등록값을 그대로 사용합니다."
fi

printf '\n\033[1;32m배포가 끝났습니다.\033[0m\n  직원용 웹 주소: %s\n' "$SITE"
