#!/usr/bin/env bash
# Configuración ficticia para compilar y probar sin datos reales ni llaves de producción.
set -euo pipefail

cat > app/google-services.json <<'JSON'
{
  "project_info": {
    "project_number": "100000000000",
    "project_id": "semex-pruebas",
    "storage_bucket": "semex-pruebas.appspot.com"
  },
  "client": [
    {
      "client_info": {
        "mobilesdk_app_id": "1:100000000000:android:0000000000000000000000",
        "android_client_info": { "package_name": "com.aistudio.bluefactoryvoc.kvrnxd" }
      },
      "oauth_client": [
        {
          "client_id": "100000000000-android.apps.googleusercontent.com",
          "client_type": 1,
          "android_info": { "package_name": "com.aistudio.bluefactoryvoc.kvrnxd", "certificate_hash": "HUELLA_DE_PRUEBA" }
        },
        { "client_id": "100000000000-prueba.apps.googleusercontent.com", "client_type": 3 }
      ],
      "api_key": [ { "current_key": "AIzaSyPRUEBA000000000000000000000000000" } ],
      "services": { "appinvite_service": { "other_platform_oauth_client": [] } }
    }
  ],
  "configuration_version": "1"
}
JSON

rm -f debug.keystore
keytool -genkeypair -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android \
  -keyalg RSA -keysize 2048 -validity 30 -dname "CN=Solo pruebas" 2>/dev/null

# La versión de distribución se firma por el mismo camino que la real: llave nueva, secreto y comprobación
folder=$(mktemp -d)
bash deploy/crear-llave.sh "$folder"
sha1=$(openssl x509 -in "$folder/certificado.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d : | tr A-F a-f)
sed "s/HUELLA_DE_PRUEBA/$sha1/" app/google-services.json > "$folder/google-services.json"
SEMEX_RELEASE=$(cd "$folder" && tar -czf - semex-release.p12 clave.txt google-services.json | base64 -w0) \
  bash .github/scripts/preparar-firma.sh
