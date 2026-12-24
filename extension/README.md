# Extensão do Shelfaware para o Firefox

Traz para o Shelfaware o que você assiste nos serviços de streaming. Por enquanto, a
Netflix ([spec 0009](../docs/shelfaware/specs/0009-extension-netflix.md)).

Ela pede permissão só para o endereço da sua instância e, se você ligar a Netflix, para
`www.netflix.com`. Guarda uma chave própria (nunca a sua senha), não lê os seus cookies e
não manda nada a ninguém além da instância
([spec 0008](../docs/shelfaware/specs/0008-extension-base.md)).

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

## Ligar a Netflix

Os [termos da Netflix](https://help.netflix.com/legal/termsofuse) não permitem acesso
automatizado: a conta pode sofrer restrição. Ligar é uma escolha de cada pessoa, e o
[arquivo do histórico](../docs/shelfaware/specs/0006-netflix-file.md) continua servindo
para quem preferir não ligar.

1. Clique no ícone da extensão → **Ligar a Netflix**, leia o texto, confirme e permita.
2. Se o navegador não estiver logado, **Entrar na Netflix** abre uma janela pequena com a
   página de verdade da Netflix. Ela fecha sozinha depois do login.
3. A janela do ícone mostra o nome do perfil ativo: confirme se é o seu. Antes disso nada
   do histórico é lido.
4. A primeira sincronização lê o histórico inteiro, um pedido por segundo (alguns minutos),
   e espera a sua conferência na tela **Sincronização**. As seguintes, uma por dia, leem só
   o que é novo.

| A extensão diz | O que fazer |
|---|---|
| precisa entrar de novo | **Entrar na Netflix** |
| outro perfil está ativo | Na Netflix, volte para o perfil escolhido |
| o serviço recusou | Nada: ela tenta no dia seguinte. Depois de três dias seguidos, só quando você pedir |
| o serviço mudou | A extensão precisa de atualização; use o arquivo do histórico |
| o serviço não respondeu | Conferir a internet; ela tenta de novo |

Uma sessão aberta só dentro de um contêiner do Firefox não é vista.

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

Conectar de novo no mesmo endereço, sem desconectar antes, mantém a Netflix ligada. Em
outro endereço ela é desligada: ligue e confirme o perfil de novo, porque o histórico
passa a ir para lá. Desconectar apaga tudo da extensão.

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
| `src/services/` | Uma pasta por serviço, com o mesmo contrato (`types.ts`); hoje `netflix/` |

Os testes da Netflix usam respostas inventadas no formato das de verdade. Histórico real,
página salva ou título assistido não entram no repositório.
