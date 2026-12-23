# Extensão do Shelfaware para o Firefox

Traz para o Shelfaware o que você assiste nos serviços de streaming. Por enquanto ela
conecta com a sua instância e faz uma sincronização de teste, com dados inventados; a
leitura da Netflix é a [spec 0009](../docs/shelfaware/specs/0009-extension-netflix.md).

O que ela pode fazer está na [spec 0008](../docs/shelfaware/specs/0008-extension-base.md):
pede permissão só para o endereço da sua instância, guarda uma chave própria (nunca a sua
senha) e não manda nada a ninguém além da instância.

Precisa do Firefox 140 ou mais novo, no computador.

## Conectar

1. No Shelfaware, abra **Sincronização** e clique em **Conectar extensão**. Aparece um código.
2. Com essa tela aberta, clique no ícone da extensão. Ele fica no botão de extensões da barra
   (a peça de quebra-cabeça); dá para fixar na barra por ali.
3. O endereço e o código já vêm preenchidos. Clique em **Conectar** e permita o endereço.

Dá para digitar o endereço e o código na mão. Depois da primeira conexão, a tela e a extensão
se falam sozinhas.

Se o endereço for `http://` e não for o próprio computador, a extensão avisa: o histórico
passaria pela rede sem proteção.

## Instalar de vez: assinar

O Firefox comum só instala extensão assinada pela Mozilla. A assinatura é gratuita, sem
publicar na loja.

1. Crie uma conta em <https://addons.mozilla.org> e gere as chaves de API em
   <https://addons.mozilla.org/developers/addon/api/key/>.
2. No terminal, coloque as chaves só no ambiente, sem gravar em arquivo nem deixar no
   histórico (cada `read` espera você colar e apertar Enter):

   ```sh
   read -r WEB_EXT_API_KEY && read -rs WEB_EXT_API_SECRET && export WEB_EXT_API_KEY WEB_EXT_API_SECRET
   ./scripts/build-extension.sh --sign
   ```

   Essas chaves assinam em seu nome: não as coloque no repositório nem em conversas.
3. No Firefox, abra `about:addons`, a engrenagem, **Instalar extensão de um arquivo…** e
   escolha o `.xpi` de `extension/web-ext-artifacts/`.

Para uma versão nova, aumente `version` em [package.json](package.json) (a Mozilla recusa
assinar o mesmo número duas vezes), assine e instale o arquivo: a conexão continua.

## Testar sem assinar

`about:debugging` → **Este Firefox** → **Carregar extensão temporária…** → o
`manifest.json` de `extension/.output/firefox-mv3/`, depois de `npm run build`. Ela some
quando o Firefox fecha.

## Desenvolver

Dentro de `extension/`:

```sh
npm ci            # dependências
npm run dev       # abre um Firefox separado, com a extensão, e recarrega a cada mudança
npm test          # testes
npm run typecheck
npm run gen:api   # tipos da API, a partir de ../frontend/openapi.yaml
```

| Onde | O quê |
|---|---|
| `entrypoints/` | O que o Firefox carrega: segundo plano, ponte na página, janela do ícone |
| `src/background.ts` | Conectar, sincronizar, agenda e quem pode falar com a extensão |
| `src/bridge.ts`, `src/protocol.ts` | A conversa com a página (o outro lado: `frontend/src/app/extension.ts`) |
| `src/services/` | Um arquivo por serviço; hoje só o de teste |
