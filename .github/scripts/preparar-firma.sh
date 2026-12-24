#!/usr/bin/env bash
# Abre el secreto SEMEX_RELEASE (llave de firma, contraseña y google-services.json) que prepara deploy/desplegar.sh
# y comprueba que Firebase reconozca esa llave: si no, la app se instalaría pero nadie podría entrar con Google.
set -euo pipefail
umask 077
folder="$RUNNER_TEMP/semex-release"
mkdir -p "$folder"

if ! printf '%s' "$SEMEX_RELEASE" | tr -d '[:space:]' | base64 -d 2>/dev/null | tar -xzf - -C "$folder" 2>/dev/null; then
  echo "::error title=SEMEX_RELEASE::GitHub Secret SEMEX_RELEASE 값이 올바르지 않습니다. SEMEX_RELEASE.txt 전체를 다시 복사해 등록해 주십시오."
  exit 1
fi

password=$(cat "$folder/clave.txt")
echo "::add-mask::$password"
sha1=$(openssl pkcs12 -in "$folder/semex-release.p12" -passin "file:$folder/clave.txt" -nokeys |
  openssl x509 -noout -fingerprint -sha1 | cut -d= -f2 | tr -d : | tr A-F a-f)
if ! grep -q "$sha1" "$folder/google-services.json"; then
  echo "::error title=Google login::Firebase에 이 서명 키가 등록되지 않았습니다. deploy/desplegar.sh를 다시 실행하고 새 SEMEX_RELEASE.txt를 등록해 주십시오."
  exit 1
fi

cp "$folder/google-services.json" app/google-services.json
{
  echo "KEYSTORE_PATH=$folder/semex-release.p12"
  echo "STORE_PASSWORD=$password"
  echo "KEY_PASSWORD=$password"
} >> "$GITHUB_ENV"
echo "- 서명 키 SHA-1: \`$sha1\` (Firebase 등록 확인)" >> "$GITHUB_STEP_SUMMARY"
