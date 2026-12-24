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
        { "client_id": "100000000000-prueba.apps.googleusercontent.com", "client_type": 3 }
      ],
      "api_key": [ { "current_key": "AIzaSyPRUEBA000000000000000000000000000" } ],
      "services": { "appinvite_service": { "other_platform_oauth_client": [] } }
    }
  ],
  "configuration_version": "1"
}
JSON

make_key() { # archivo alias contraseña
  keytool -genkeypair -keystore "$1" -alias "$2" -storepass "$3" -keypass "$3" \
    -keyalg RSA -keysize 2048 -validity 30 -dname "CN=Solo pruebas" 2>/dev/null
}
rm -f debug.keystore my-upload-key.jks
make_key debug.keystore androiddebugkey android
make_key my-upload-key.jks upload solo-pruebas
