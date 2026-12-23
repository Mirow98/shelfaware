#!/bin/sh
# Constrói a extensão do Firefox (extension/). Com --sign, pede a assinatura à
# Mozilla, sem publicar na loja, e deixa o .xpi em extension/web-ext-artifacts/.
# As chaves da conta Mozilla vêm só do ambiente: ver extension/README.md.
set -eu
cd "$(dirname "$0")/../extension"

case "${1:-}" in
  "") SIGN="" ;;
  --sign)
    SIGN=1
    : "${WEB_EXT_API_KEY:?defina WEB_EXT_API_KEY (ver extension/README.md)}"
    : "${WEB_EXT_API_SECRET:?defina WEB_EXT_API_SECRET (ver extension/README.md)}"
    ;;
  *)
    echo "uso: $0 [--sign]" >&2
    exit 2
    ;;
esac

npm ci
npm run -s typecheck
npm test
npm run -s zip
VERSION="$(node -p "require('./package.json').version")"

if [ -z "$SIGN" ]; then
  echo "Extensão $VERSION construída em extension/.output (sem assinatura)."
  exit 0
fi

# O código vai junto porque o que se assina é o código já empacotado.
npx web-ext sign --channel unlisted \
  --source-dir .output/firefox-mv3 \
  --artifacts-dir web-ext-artifacts \
  --upload-source-code ".output/shelfaware-extension-$VERSION-sources.zip"
echo "Arquivo assinado em extension/web-ext-artifacts."
