#!/usr/bin/env bash
# Publica la web de SEMEX en Firebase: reglas de seguridad, página, contraseña del propietario y una prueba real al final.
# Se ejecuta en Google Cloud Shell con la cuenta propietaria del proyecto. Se puede repetir las veces que haga falta.
# Funciona con el plan gratuito. Los mensajes están en coreano porque los lee el propietario. Pruebas: tests/deploy/desplegar.test.js
set -euo pipefail
cd "$(dirname "$0")/.."

export PROJECT=gen-lang-client-0968735728
export SITE="https://$PROJECT.web.app"
export GOOGLE_CLOUD_QUOTA_PROJECT=$PROJECT
IDENTITY="https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config"

step() { printf '\n\033[1;34m▶ %s\033[0m\n' "$1"; }
ok() { printf '  \033[32m✔\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
stop() { printf '\n\033[31m✖ %s\033[0m\n' "$1"; exit 1; }

firebase() { npx --yes firebase-tools@16.0.1 "$@" --project "$PROJECT"; }
# Lee JSON por la entrada y muestra el resultado de una expresión de JavaScript sobre él (r)
json() { node -e 'const r = JSON.parse(require("fs").readFileSync(0)); const v = Function("r", "return " + process.argv[1])(r); if (v !== undefined) console.log(v)' "$1"; }
renew() { TOKEN=$(gcloud auth print-access-token) || stop "Google 계정 인증을 확인하지 못했습니다. Cloud Shell을 새로 여신 뒤 다시 실행해 주십시오."; export TOKEN; }

# ----------------------------------------------------------------------------------------------------
step "1/5 프로젝트 확인"
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" && nvm install 24 >/dev/null || stop "Node 22 이상이 필요합니다. 'nvm install 24' 실행 후 다시 시도해 주십시오."
fi
gcloud config set project "$PROJECT" >/dev/null 2>&1
gcloud services enable firebase.googleapis.com firebaserules.googleapis.com firestore.googleapis.com \
  identitytoolkit.googleapis.com firebasehosting.googleapis.com --project "$PROJECT" ||
  stop "Firebase 프로젝트에 접근할 수 없습니다. Cloud Shell 오른쪽 위 계정이 프로젝트 소유자 계정인지 확인해 주십시오."
if ! apps=$(firebase apps:list WEB --json); then
  warn "Firebase 로그인이 필요합니다. 아래 안내에 따라 주소를 열고 코드를 붙여 넣어 주십시오."
  firebase login --no-localhost
  apps=$(firebase apps:list WEB --json) || stop "Firebase에 로그인하지 못했습니다."
fi
DATABASE=$(json 'r.firestore[0].database' < firebase.json)
export DATABASE
ok "$PROJECT"

# ----------------------------------------------------------------------------------------------------
step "2/5 보안 규칙과 비밀번호 로그인"
firebase deploy --only firestore --non-interactive || stop "보안 규칙을 배포하지 못했습니다. 이후 단계는 진행하지 않았습니다."
ok "보안 규칙 적용"
renew
# Solo la usan los paneles (Admin). Las cuentas de los empleados viven en la base de datos
curl -fsS -X PATCH "$IDENTITY?updateMask=signIn.email.enabled,signIn.email.passwordRequired" \
  -H "Authorization: Bearer $TOKEN" -H "X-Goog-User-Project: $PROJECT" -H "Content-Type: application/json" \
  -d '{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}' >/dev/null ||
  stop "비밀번호 로그인을 켜지 못했습니다. Firebase 콘솔에서 Authentication을 한 번 열어 '시작하기'를 누른 뒤 다시 실행해 주십시오."
ok "관리자용 비밀번호 로그인 사용"

# ----------------------------------------------------------------------------------------------------
step "3/5 웹 페이지 게시"
# El sitio va antes que la app web: sin él, el CLI preguntaría un nombre
if [ "$(firebase hosting:sites:list --json | json "r.result.sites.some((site) => site.name.endsWith('/$PROJECT'))")" != true ]; then
  firebase hosting:sites:create "$PROJECT" --non-interactive >/dev/null || stop "웹 주소를 만들지 못했습니다."
fi
WEB_APP=$(json 'r.result[0]?.appId' <<<"$apps")
[ -n "$WEB_APP" ] || WEB_APP=$(firebase apps:create WEB "SEMEX Web" --non-interactive --json | json 'r.result.appId')
firebase apps:sdkconfig WEB "$WEB_APP" --json |
  json "JSON.stringify({ apiKey: r.result.sdkConfig.apiKey, projectId: '$PROJECT', authDomain: '$PROJECT.firebaseapp.com', databaseId: '$DATABASE' })" > web/firebase-config.json
firebase deploy --only hosting --non-interactive || stop "웹 페이지를 게시하지 못했습니다."
ok "$SITE"

# ----------------------------------------------------------------------------------------------------
step "4/5 1차 관리자 비밀번호"
renew
state=$(node deploy/propietario.mjs estado) || stop "데이터베이스를 읽지 못했습니다."
answer=y
if [ "$(json r.owner <<<"$state")" = true ]; then
  read -r -p "  이미 설정되어 있습니다. 새 비밀번호로 바꾸시겠습니까? 그대로 두려면 Enter, 바꾸려면 y: " answer || answer=
fi
OWNER_PASSWORD=
if [ "${answer,,}" = y ]; then
  # Se ve lo que se escribe: a ciegas y dos veces, la gente se equivoca. La línea se borra al presionar Enter
  while true; do
    printf '  사용할 비밀번호를 입력하고 Enter를 누르십시오. 8자 이상이며, 입력한 글자는 저장할 때 화면에서 지워집니다.\n'
    read -r -p "  비밀번호: " OWNER_PASSWORD || stop "비밀번호를 입력받지 못했습니다."
    printf '\033[1A\033[2K\r'
    renew # el permiso de Google pudo vencer mientras se escribía
    if printf '%s' "$OWNER_PASSWORD" | node deploy/propietario.mjs crear; then break; else [ $? = 2 ] || stop "비밀번호를 저장하지 못했습니다."; fi
  done
  ok "1차 관리자 비밀번호 저장"
else
  ok "기존 비밀번호 유지"
fi
renew
node deploy/propietario.mjs preparar || warn "기존 데이터를 이번 버전에 맞게 준비하지 못했습니다. 이 스크립트를 한 번 더 실행해 주십시오."

# ----------------------------------------------------------------------------------------------------
step "5/5 실제 서버 점검"
export OWNER_PASSWORD
if node deploy/comprobar.mjs; then
  printf '\n\033[1;32m배포가 끝났습니다.\033[0m\n  직원용 주소: %s\n  1차 관리자: %s/#/admin/owner\n  QR 코드는 1차 관리자 화면의 "QR 코드" 메뉴에서 인쇄하십시오.\n  직원 계정은 "직원" 메뉴에서 만듭니다. 직원은 QR 코드로 접속해 받은 사번과 비밀번호로 로그인하고, "내 계정"에서 비밀번호를 바꿀 수 있습니다.\n' "$SITE" "$SITE"
else
  stop "점검에서 문제가 발견되었습니다. 위의 ✖ 줄을 그대로 복사해 알려 주시면 원인을 확인하겠습니다."
fi
