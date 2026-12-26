# Extensão do Shelfaware para o Firefox

Traz para o Shelfaware o que você assiste na Netflix
([spec 0009](../docs/shelfaware/specs/0009-extension-netflix.md)) e no Crunchyroll
([spec 0022](../docs/shelfaware/specs/0022-extension-crunchyroll.md)).

Ela pede permissão só para o endereço da sua instância e, para cada serviço que você ligar,
para o endereço dele (`www.netflix.com`, `www.crunchyroll.com`). Guarda uma chave própria (nunca a sua senha), não lê os seus cookies e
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

## Ligar o Crunchyroll

Os [termos do Crunchyroll](https://www.crunchyroll.com/tos/) não permitem acesso
automatizado: a conta pode ser suspensa. Ligar é uma escolha de cada pessoa.

Para ler o histórico a extensão pede ao Crunchyroll um passe de poucos minutos, como a
página deles faz. O passe fica só na memória e não vai para o Shelfaware. A conta passa a
mostrar um aparelho chamado “Shelfaware”, talvez com um e-mail de aviso.

Os passos e os estados são os da Netflix: ligar, entrar se preciso, confirmar o perfil e
conferir a primeira importação. Os animes entram pelo catálogo do Shelfaware; o que ficar em
dúvida espera a sua resposta. Não há arquivo de histórico do Crunchyroll: uma importação
desfeita volta por **Trazer de novo**, na tela dela.

**Atualize o Shelfaware antes da extensão.** Um Shelfaware anterior recusa o que a
extensão 0.3.0 manda do Crunchyroll.

## Instalar de vez: assinar

O Firefox comum só instala extensão assinada pela Mozilla. A assinatura é gratuita, sem
publicar na loja.

```sh
./scripts/sign-extension.sh
```

O roteiro para em cada passo e diz o que fazer:

1. Constrói e testa a extensão, sozinho.
2. Abre a [página das chaves](https://addons.mozilla.org/developers/addon/api/key/) da
   Mozilla e pede as duas. Elas assinam em seu nome: não são gravadas, e não devem ir para
   o repositório nem para conversas.
3. Manda para a Mozilla assinar e espera; leva alguns minutos.
4. Abre o `.xpi` assinado no Firefox, para você confirmar a instalação. Ele fica em
   `extension/web-ext-artifacts/`; rodar de novo só instala.

Para uma versão nova, aumente `version` em [package.json](package.json) (a Mozilla recusa
assinar o mesmo número duas vezes) e rode o roteiro outra vez: a conexão continua.

Conectar de novo no mesmo endereço, sem desconectar antes, mantém os serviços ligados. Em
outro endereço eles são desligados: ligue e confirme o perfil de novo, porque o histórico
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
| `src/services/` | Uma pasta por serviço, com o mesmo contrato (`types.ts`); `netflix/` e `crunchyroll/` |

Os testes dos serviços usam respostas inventadas no formato das de verdade. Histórico real,
página salva ou título assistido não entram no repositório.
