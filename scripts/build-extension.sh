#!/bin/sh
# Testa e constrói a extensão do Firefox (extension/), sem assinar.
# Para assinar e instalar: ./scripts/sign-extension.sh
set -eu
cd "$(dirname "$0")/../extension"

npm ci
npm run -s typecheck
npm test
npm run -s zip
echo "Extensão $(node -p "require('./package.json').version") construída em extension/.output (sem assinatura)."
