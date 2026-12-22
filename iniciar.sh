#!/bin/sh
# Abre En Tu Puerta en Mac o Linux (necesita Node.js 22 o más nuevo).
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "No encontramos Node.js. Instalalo desde https://nodejs.org (versión LTS)."; exit 1; }
exec node --disable-warning=ExperimentalWarning server.js
