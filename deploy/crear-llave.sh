#!/usr/bin/env bash
# Crea en la carpeta indicada la llave con la que se firma la app Android (semex-release.p12) y su contraseña (clave.txt).
# Con otra llave, los teléfonos rechazarían las actualizaciones: se crea una sola vez y se conserva.
set -euo pipefail
umask 077
mkdir -p "$1"
cd "$1"
openssl rand -hex 24 > clave.txt
openssl req -x509 -newkey rsa:3072 -sha256 -days 10950 -nodes -subj "/CN=SEMEX/O=SEMEX/C=MX" \
  -keyout llave.pem -out certificado.pem 2>/dev/null
openssl pkcs12 -export -name upload -inkey llave.pem -in certificado.pem -passout file:clave.txt -out semex-release.p12
rm llave.pem
