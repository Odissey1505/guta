#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo; echo "  Потрібен Node.js. Завантаж його з https://nodejs.org (версія LTS), встанови й запусти цей файл ще раз."; read -r; exit; fi
(sleep 1; open http://localhost:8080) &
node server/server.mjs
