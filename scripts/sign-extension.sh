#!/usr/bin/env bash
# Assina a extensão do Firefox e abre a instalação, um passo de cada vez.
# A Mozilla só confere e assina: nada é publicado na loja. As chaves são pedidas
# na hora, passam só para o programa que assina e não são gravadas.
set -euo pipefail
cd "$(dirname "$0")/.."

KEYS_PAGE="https://addons.mozilla.org/developers/addon/api/key/"
SIGNED="extension/web-ext-artifacts"

step() { printf '\n\033[1m== Passo %s de 4: %s\033[0m\n\n' "$1" "$2"; }
stop() { printf '\n\033[1mParou aqui:\033[0m %s\n' "$1" >&2; exit 1; }
pause() { read -rp "$1" _ || stop "sem resposta."; }
open_in() { command -v "$1" >/dev/null && ("$@" >/dev/null 2>&1 &); }

VERSION="$(node -p "require('./extension/package.json').version")"
signed_file() { find "$SIGNED" -maxdepth 1 -name "*-$VERSION.xpi" 2>/dev/null | head -n 1; }

echo "Extensão do Shelfaware, versão $VERSION"

if [ -n "$(signed_file)" ]; then
  echo "Esta versão já está assinada: vou direto para a instalação."
else
  step 1 "construir e testar (não precisa fazer nada)"
  ./scripts/build-extension.sh || stop "a construção falhou; a mensagem está acima."

  step 2 "pegar as suas chaves da Mozilla"
  cat <<TEXT
  1. Vou abrir esta página no Firefox: $KEYS_PAGE
  2. Entre com a sua conta da Mozilla (ou crie uma; é grátis).
  3. Se ainda não houver chaves, clique no botão para gerar novas credenciais.
     A página mostra dois valores:
       Emissor JWT (JWT issuer)    parecido com  user:12345678:910
       Segredo JWT (JWT secret)    uma sequência longa de letras e números
     O segredo só aparece ao gerar. Se perdeu, gere de novo.

  São como uma senha: não mande a ninguém, nem cole em conversas.

TEXT
  pause "Aperte Enter para abrir a página... "
  open_in firefox "$KEYS_PAGE" || echo "Não achei o Firefox: abra o endereço acima."

  echo
  while read -rp "Cole o Emissor JWT e aperte Enter: " ISSUER || stop "sem resposta."; do
    ISSUER="${ISSUER//[[:space:]]/}"
    [[ "$ISSUER" == user:* ]] && break
    echo "  Esse valor não é o emissor: ele começa com \"user:\"."
  done
  while read -rsp "Cole o Segredo JWT e aperte Enter (não aparece na tela): " SECRET || stop "sem resposta."; do
    echo
    SECRET="${SECRET//[[:space:]]/}"
    [[ -n "$SECRET" && "$SECRET" != user:* ]] && break
    echo "  Esse valor está vazio ou é o emissor de novo."
  done

  step 3 "assinar na Mozilla (alguns minutos; deixe o terminal aberto)"
  # O código vai junto porque o que se assina é o código já empacotado.
  (
    cd extension
    WEB_EXT_API_KEY="$ISSUER" WEB_EXT_API_SECRET="$SECRET" \
      ./node_modules/.bin/web-ext sign --channel unlisted \
      --source-dir .output/firefox-mv3 \
      --artifacts-dir web-ext-artifacts \
      --upload-source-code ".output/shelfaware-extension-$VERSION-sources.zip"
  ) || stop "a Mozilla não assinou. Pela mensagem acima:
  - \"401\" ou \"Unauthorized\": chave errada. Rode de novo e cole as chaves outra vez.
  - \"Version $VERSION already exists\": já foi enviada. Baixe o .xpi em
    https://addons.mozilla.org/developers/addons, guarde-o em $SIGNED com
    o nome terminado em -$VERSION.xpi e rode de novo.
  - Demorou demais: ela segue analisando. O .xpi aparecerá no mesmo endereço."
  unset ISSUER SECRET
  [ -n "$(signed_file)" ] || stop "o arquivo assinado não apareceu em $SIGNED."
fi

FILE="$PWD/$(signed_file)"
step 4 "instalar no Firefox"
cat <<TEXT
  Arquivo assinado: $FILE

  1. Vou abrir o arquivo no Firefox. Ele pergunta se pode instalar: confirme.
     Se nada aparecer: abra about:addons, clique na engrenagem,
     "Instalar extensão de um arquivo..." e escolha o arquivo acima.
  2. Em about:addons, clique em Shelfaware e confira a versão: $VERSION.
  3. Clique no ícone da extensão. Quem já estava conectado continua conectado.

TEXT
pause "Aperte Enter para abrir a instalação... "
open_in firefox "$FILE" || echo "Não achei o Firefox: siga pelo about:addons."
echo "Pronto. Falta só confirmar no Firefox."
