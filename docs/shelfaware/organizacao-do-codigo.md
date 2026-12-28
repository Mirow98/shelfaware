# Organização do código próprio

Como escrever código no Shelfaware sem dificultar a sincronização com o Yamtrack. As decisões por trás destas regras estão em [direcionamento.md](direcionamento.md). O fluxo de sincronização em si (branches, tags, comandos) está em [fluxo-do-fork.md](fluxo-do-fork.md).

## Princípio

**Estender o Yamtrack, não editá-lo.** Cada arquivo do Yamtrack alterado pode gerar conflito na próxima versão. O código próprio fica em arquivos e apps próprios, e as alterações em arquivos do Yamtrack ficam limitadas a poucas linhas, todas marcadas e listadas.

## Estrutura

```text
src/
├── shelfaware/                  # app Django próprio (pode virar vários apps, um por funcionalidade grande)
│   ├── models.py                # modelos novos, ligados aos do Yamtrack por ForeignKey/OneToOne
│   ├── migrations/              # só migrations deste app
│   ├── views.py, urls.py, forms.py, signals.py
│   ├── templates/shelfaware/    # templates novos
│   ├── templates_override/      # só ajustes mínimos de identidade (ver Templates)
│   ├── static/shelfaware/       # CSS, JS, imagens próprias
│   ├── locale/                  # traduções das strings próprias
│   ├── api/                     # endpoints DRF do front novo (/api/shelfaware/v1/)
│   ├── library.py               # consultas da biblioteca: as leituras do Yamtrack ficam aqui
│   ├── home.py                  # seções do Início: mês, continuar, lançamentos e a disposição salva
│   ├── activity.py              # o que foi visto, jogado e lido em cada dia (vale para o mês, o Calendário e a página do título)
│   ├── agenda.py                # um mês do Calendário: lançamentos, consumo e o que entrou em "Quero ver"
│   ├── lists.py                 # as listas e as metas: o que conta como feito, filtros, seções e ordem (spec 0026)
│   ├── anime_calendar.py        # quando sai cada episódio de anime: dia do TVDB, hora do MyAnimeList (sem AniList)
│   ├── stats.py                 # os números do Dashboard (um ano ou tudo), com a mesma regra de tempo do mês
│   ├── actions.py               # tudo que grava, pelas regras dos modelos do Yamtrack
│   ├── release.py               # o que pode ser marcado e o que conta como lançado (episódios sem data)
│   ├── catalogue.py             # busca no catálogo online (provedores do Yamtrack)
│   ├── covers.py, durations.py  # cores das lombadas e durações, buscadas em segundo plano
│   ├── igdb_series.py           # franquia, vídeos e imagens de um jogo, numa consulta própria ao IGDB
│   ├── cast.py                  # personagens de um anime, com foto e voz (TVDB; na falta, MyAnimeList)
│   ├── patience.py              # quanto a página espera pelas partes opcionais de um provedor
│   ├── tvdb_data.py             # consultas ao TVDB e qual título de lá é cada anime
│   ├── anime_groups.py          # quais animes do MyAnimeList andam juntos, e as correções de cada pessoa (spec 0020)
│   ├── anime_cards.py           # um card só para as temporadas de um anime, na biblioteca e no Início
│   ├── companies.py             # quem fez cada título: estúdios (TMDB, MyAnimeList), desenvolvedoras e publicadoras (IGDB)
│   ├── info.py                  # gêneros, episódios e quem fez, também em segundo plano
│   ├── steam.py                 # a conta Steam de cada pessoa: horas e jogos (spec 0015)
│   ├── steam_web.py             # como a Steam é consultada, com a chave sempre no cabeçalho
│   ├── steam_achievements.py, steam_wishlist.py  # conquistas e lista de desejos da Steam
│   ├── streaming/               # o que vem dos serviços de streaming (specs 0005 a 0007)
│   ├── tasks.py                 # as tarefas do Celery: cores, durações, gêneros e importações
│   ├── management/commands/     # comandos próprios (compute_cover_colors, fetch_durations, fetch_info)
│   ├── spa.py                   # serve o build do front na rota /app/
│   ├── static/shelfaware/app/   # build do front (gerado, fora do git)
│   └── tests/
├── config/
    ├── settings_shelfaware.py       # from .settings import * + ajustes do fork
    ├── urls_shelfaware.py           # URLs do fork na frente das do Yamtrack
    └── test_settings_shelfaware.py  # o mesmo para os testes
frontend/                            # front novo: React + TypeScript + Vite (ver direcionamento.md)
├── src/api/                         # cliente tipado (schema.d.ts gerado), CSRF e login headless
├── src/app/                         # casca: sessão, menus, barra superior, consultas
├── src/components/                  # peças: pôster, card (card/), estante (shelf/), catálogo (catalogue/), calendário (calendar/), dashboard (dashboard/), controles (ui/), ícones
├── src/i18n/                        # textos em pt-BR e en
├── src/routes/                      # telas
├── openapi.yaml                     # schema da API, gerado do backend
└── vite.config.ts                   # proxy para o Django no dev, saída do build
extension/                           # extensão do Firefox: projeto próprio, ver extension/README.md
scripts/                             # dev.sh, build-image.sh, build-extension.sh e sign-extension.sh
```

## Onde cada tipo de mudança entra

| Necessidade | Como fazer | Arquivo do Yamtrack alterado |
| --- | --- | --- |
| Configuração | `config/settings_shelfaware.py` importa tudo de `config/settings.py` e acrescenta o que precisar (app em `INSTALLED_APPS`, pasta de templates, variáveis novas). Ativado por `DJANGO_SETTINGS_MODULE=config.settings_shelfaware` no ambiente: `manage.py`, `wsgi.py` e `celery.py` usam `setdefault`, então respeitam a variável. | Nenhum |
| Dados novos (reviews, diário, feed) | Modelos no app próprio, apontando para os modelos do Yamtrack. | Nenhum |
| Reagir a algo do Yamtrack (ex.: item marcado como visto) | Signals (`post_save`, `post_delete`) registrados no `apps.py` do app próprio. | Nenhum |
| Mudar uma tela ou view existente | View no app próprio que chama (ou herda de) a do Yamtrack e uma URL com o mesmo caminho em `shelfaware/urls.py`. O `urls_shelfaware.py` coloca as URLs do fork **antes** das do Yamtrack, então a do fork vence. | Nenhum |
| Páginas novas | Views e URLs no app próprio. | Nenhum |
| Telas de funcionalidades novas | No front novo (`frontend/`), consumindo a API do app `shelfaware`. Não em templates Django. | Nenhum |
| Visual e identidade das telas do Yamtrack (nome, logo) | Só se indispensável, com override mínimo de bloco (ver Templates). | Nenhum |
| Traduções | `locale/` do app próprio: o Django encontra sozinho. | Nenhum |
| Endpoint para o front | View DRF em `shelfaware/api/` com `@method_decorator(login_not_required, name="dispatch")` (sem isso o login obrigatório do Yamtrack redireciona a chamada para a página de login, em vez de responder 401/403). Depois, `cd frontend && npm run gen:api` para regenerar o `openapi.yaml` e os tipos do cliente. | Nenhum |
| Testes | `src/shelfaware/tests/`, rodando com `uv run pytest src --ds=config.test_settings_shelfaware` (a opção `--ds` tem prioridade sobre o `pytest.ini`). Salvar um modelo de mídia chama a API do provedor: use `@patch("app.models.providers.services.get_media_metadata")` como os testes do Yamtrack. | Nenhum |

### Nunca alterar modelos nem migrations do Yamtrack

É a regra mais importante. Se o fork criar `src/app/migrations/0065_...` e o Yamtrack publicar outra `0065_...`, as duas entram em conflito, e o banco de quem já rodou a do fork fica num estado que a versão nova não reconhece. Em vez de adicionar um campo a um modelo do Yamtrack, crie um modelo próprio com `OneToOneField` para ele. As migrations do app próprio só *dependem* das do Yamtrack, sem conflito.

### Templates

> **Regra:** os templates do Yamtrack não são editados nem copiados. A próxima versão do Yamtrack reescreve 51 dos 74 templates para traduções ([direcionamento.md](direcionamento.md#3-interface-os-templates-do-yamtrack-ficam-intocados--decidida)). Telas novas vão para o front novo. O mecanismo abaixo fica disponível só para ajustes mínimos de identidade, e só a opção 1.

> O `settings_shelfaware.py` troca o `ROOT_URLCONF` para `config.urls_shelfaware`, que importa as URLs do Yamtrack e põe as do fork na frente. Assim o `config/urls.py` do Yamtrack não é editado.

O `config/settings.py` do Yamtrack busca templates primeiro em `src/templates/` e só depois nos apps. Para substituir um template, o settings próprio coloca `src/shelfaware/templates_override/` **antes** dessa pasta em `TEMPLATES["DIRS"]`. Um arquivo com o mesmo caminho passa a valer no lugar do original.

Do jeito mais leve para o mais pesado:

1. **Estender e sobrescrever só um bloco.** Atenção: se um template filho (por exemplo `lists/custom_lists.html`) redefine o mesmo bloco sem `{{ block.super }}`, a versão do filho vence a do override. Escolha blocos que as páginas filhas não redefinem, ou confira na página que importa. O override pode começar com `{% extends "base.html" %}` mesmo se chamando `base.html`: o Django carrega o próximo template com esse nome na ordem de busca, que é o original. Basta redefinir o `{% block %}` desejado (o `base.html` já tem `extra_head`, `content`, `sidebar_*` etc.).
2. **Criar o bloco que falta.** Se não houver bloco no lugar certo, acrescentar no template original um bloco vazio, `{% block shelfaware_xxx %}{% endblock %}`. É uma alteração de uma linha, que raramente conflita.
3. **Copiar o template inteiro.** Não usar (ver a regra acima). Registrado aqui só para documentar o risco: A cópia não gera conflito quando o original muda, ela simplesmente fica desatualizada sem aviso. Anote no topo da cópia de qual versão ela veio (`{# shelfaware: copiado da v0.26.3 #}`) e registre na tabela de pontos de contato.

## Quando for inevitável alterar o Yamtrack

- Mantenha a alteração mínima e marque com um comentário: `# shelfaware: motivo` (Python) ou `{# shelfaware: motivo #}` (templates).
- Registre na tabela abaixo.
- Faça um commit separado para essas alterações ("cola"), sem misturar com a funcionalidade.
- Se a mudança for útil para qualquer usuário do Yamtrack (correção de bug, melhoria genérica), abra um PR no Yamtrack a partir do `dev`. Se for aceito, ela volta numa versão futura e deixa de ser diferença.

Para ver todos os arquivos do Yamtrack que o fork alterou (a "superfície de conflito"):

```bash
git diff release...main --stat -- . ':!src/shelfaware' ':!src/config/*shelfaware*' ':!docs/shelfaware'
```

A lista deve bater com a tabela abaixo e continuar curta.

### Pontos de contato

| Arquivo | Alteração | Motivo |
| --- | --- | --- |
| `README.md` | Seção do Shelfaware no topo | Identificar o fork e dar créditos |
| `.gitignore` | `/db/`, `docker-compose.override.yml`, cópias do banco e históricos de streaming | Dados e configuração locais |
| `NOTICE.md`, `.env.example` | Arquivos novos | Créditos e modelo de variáveis de ambiente |
| `pyproject.toml`, `uv.lock` | `djangorestframework~=3.18.2`, `drf-spectacular~=0.29.0` | API do front novo. O `dev` do Yamtrack usa a 3.17, que tem falhas de segurança corrigidas na 3.18.2: no conflito, fica a versão mais nova |
| `pyproject.toml`, `uv.lock` | `pillow~=13.0.0`, em vez de `~=12.3.0`, e correções de segurança no `uv.lock` | O Shelfaware abre capas baixadas da internet, e a 12.3 tem falhas de memória ao ler imagens. Quando o Yamtrack passar da 13, vale a dele |
| `src/events/calendar/main.py` | Uma linha: `process_anime_bulk` vem de `shelfaware.anime_calendar`, marcada com `# shelfaware:` | Os termos do AniList proíbem seu uso por trackers (spec 0019). No conflito, manter a nossa linha |
| `.dockerignore` | `frontend/node_modules`, o build do front e o que se gera em `extension/`; bancos, `.env` e históricos em qualquer pasta | Não levar para a imagem binários nativos do host (Alpine) nem dados pessoais |

A linha de `src/events/calendar/main.py` é a única alteração no código do Yamtrack (`src/app`, `src/users` etc.).

## Validação

O esqueleto em `src/shelfaware/` é um "canário": cada ponto de extensão acima tem um teste em `src/shelfaware/tests/test_canary.py` (modelo ligado ao Yamtrack, signal, URL nova, URL sobreposta, override de template). Em 2026-12-22 ele foi validado:

- Suíte completa do Yamtrack com os settings do fork: 737 testes passando e 1 falha (`test_hardcover_book`), que depende da API real do Hardcover e falha igual sem o fork. Os testes de integração com navegador (Playwright) não foram incluídos.
- Ensaio de sincronização: mesclar o `upstream/dev` (106 commits e 7 migrations novas à frente da v0.26.3) no esqueleto, em branch descartável, gerou **um** conflito, no `.gitignore`. `makemigrations --check` não detectou mudanças, o plano de migrations aplicou as do Yamtrack antes da do fork e os testes do canário continuaram passando.

Revalidado em 2026-12-22 com o setup do front (DRF, allauth headless, rota `/app/`): 716 testes passando. As 3 falhas, em `ImportYamtrackPartials`, estouram o tempo também com os settings originais do Yamtrack.

Revalidado em 2026-12-22 com a base do front novo (spec 0001): 769 testes passando e 1 falha (`test_hardcover_book`, a mesma de rede de antes); nenhum arquivo do Yamtrack alterado.

Revalidado em 2026-12-22 com a Biblioteca (spec 0002): 837 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem `shelfaware:spec-0002` testada em contêiner descartável.

Revalidado em 2026-12-23 com as páginas de título (spec 0003, partes A e B): 893 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem `shelfaware:spec-0003` construída.

Revalidado em 2026-12-23 com a parte A do Início (spec 0004): 923 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem ainda não reconstruída.

Revalidado em 2026-12-23 com o Início completo (spec 0004, partes A e B): 953 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem `shelfaware:spec-0004` testada em contêiner descartável.

Revalidado em 2026-12-23 com o Calendário (spec 0010, parte A): 970 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem ainda não construída.

Revalidado em 2026-12-23 com a Sincronização (specs 0005 e 0006, branch `feat/streaming`): 1.079 testes passando e 1 falha (`test_hardcover_book`, a mesma); nenhum arquivo do Yamtrack alterado. Imagem não construída.

Revalidado em 2026-12-23 com a `feat/streaming` sobre a `main` (specs 0005, 0006 e 0010): 1.139 testes passando e 1 falha (`test_hardcover_book`, a mesma); no front, 189 testes, tipos e build. A migração da sincronização passou a ser a `0007`; nenhum arquivo do Yamtrack alterado. Imagem não construída.

Revalidado em 2026-12-23 com a API da extensão (spec 0007, branch `feat/sync-api`): 1.177 testes passando e 2 falhas, em testes do Yamtrack que consultam provedores reais (`test_hardcover_book`, a mesma; `test_book`, sem rede naquele momento, passou rodado sozinho); no front, 195 testes, tipos, lint e build; imagem construída e `check` rodado dentro dela. Nenhum arquivo do Yamtrack alterado.

**Testes que dependem de rede:** alguns testes do Yamtrack (provedores, importações do Goodreads e do Yamtrack) consultam APIs reais. Sem chaves próprias no `.env`, eles usam as chaves padrão do Yamtrack, compartilhadas e com limite baixo. Quando o provedor responde 429, o `api_request` do Yamtrack espera e tenta de novo, sem limite de tentativas, e a suíte parece travada. Para rodar a suíte inteira sem esse risco:

```bash
uv run --with pytest-timeout pytest src --ds=config.test_settings_shelfaware --timeout 60 \
  --ignore=src/app/tests/test_integration.py --ignore=src/lists/tests/test_integration.py
```

Um teste que estourar os 60 s deve ser conferido com `--ds=config.test_settings`, que roda sem nada do fork: se falhar igual, é a rede, não o fork.

## Ao mesclar uma versão nova do Yamtrack

1. Resolver os conflitos (devem aparecer só nos pontos de contato).
2. Conferir os templates copiados: `git diff <versão anterior> <versão nova> -- src/templates/<arquivo>` mostra o que mudou no original.
3. Rodar a suíte inteira com o limite por teste (comando acima) e, no front, `npm test && npm run typecheck`.
4. Conferir se as migrations do app próprio ainda aplicam sobre as novas do Yamtrack: `python manage.py migrate --plan`.

## Front novo (`frontend/`)

| Comando (em `frontend/`) | O que faz |
| --- | --- |
| `npm install` | Instala as dependências (uma vez, ou quando o `package.json` mudar) |
| `npm run dev` | Vite com HMR em `http://127.0.0.1:5173/app/` (o `dev.sh` já inicia) |
| `npm test` | Testes (Vitest + Testing Library) |
| `npm run typecheck` | Checagem de tipos |
| `npm run build` | Gera o build em `src/shelfaware/static/shelfaware/app/`, servido pelo Django em `/app/` |
| `npm run gen:api` | Regenera `openapi.yaml` e `src/api/schema.d.ts` a partir do backend |

Como as peças se encaixam:

- **Dev:** o navegador abre o Vite (5173). O Vite repassa ao Django (8100) os caminhos `/api`, `/_allauth`, `/accounts` e `/static`, então front e API ficam na mesma origem e o cookie de sessão funciona. O proxy preserva o `Host` do navegador (`changeOrigin: false`): sem isso, a checagem de origem do CSRF do Django recusa todo POST com 403.
- **Produção:** o Django serve o `index.html` do build em qualquer rota sob `/app/` (o roteamento é do front) e o nginx da imagem serve os assets em `/static/shelfaware/app/`. A rota `/app/` também garante o cookie `csrftoken`.
- **Login:** pelo allauth headless. No navegador, `/_allauth/browser/v1/auth/login` com cookie de sessão e o cabeçalho `X-CSRFToken`. Para um app desktop, `/_allauth/app/v1/auth/login` devolve um token, enviado depois no cabeçalho `X-Session-Token`. A API aceita os dois.
- **TypeScript 5.9, não 7:** o template do Vite traz o TypeScript 7 (compilador nativo), mas o `openapi-typescript` ainda depende da API em JavaScript do 5.x.
- **Testes com IP:** fora do `runserver` e do `manage.py test`, o Yamtrack confia no cabeçalho `X-Real-IP` posto pelo nginx, e o rate limit do allauth precisa do IP do cliente. No pytest essa regra também vale, então os testes de login mandam o cabeçalho (ver `src/shelfaware/tests/test_api.py`).

### Peças e regras do front

- **Textos:** nenhum texto fixo nas telas. Todos entram em `src/i18n/pt-BR.ts` e `en.ts` (um teste confere que as chaves são as mesmas).
- **Cores e fonte:** pelos nomes definidos em `src/index.css` (`bg-panel`, `text-quiet`, `bg-film`...), não por código de cor. A fonte vem junto no build: nada é pedido ao Google.
- **Estante:** `components/shelf/` recebe uma lista de títulos e não sabe de onde eles vêm. Quantas capas e livros cabem é decidido pela função pura de `layout.ts`.
- **Links para o Yamtrack:** sempre por `yamtrackUrl()`, porque no dev as telas dele ficam em outra porta.
- **Capas:** pedir o tamanho reduzido (`components/cover.ts`).
- **Nota, várias escolhas e data:** `ui/Stars.tsx` é o único controle de nota; `ui/MultiChoice.tsx`, a escolha múltipla com busca; `title/useAskWhen.tsx` pergunta quando foi antes de gravar algo como visto.
- **Fileiras de lado:** o arrasto com o mouse é um só para o app (`app/useDragScroll.ts`); basta a fileira rolar com `overflow-x-auto`. A prateleira com páginas não rola e usa `shelf/usePageGesture.ts`.
- **Texto só para leitor de tela (`sr-only`)** é absoluto: dentro de uma fileira que rola, o contêiner precisa de `relative`, ou a página inteira alarga.

### Como se grava

- **No backend, só em `actions.py`.** Cada função faz o que a tela do Yamtrack faria: carrega a entrada da pessoa e salva pelo modelo, para conclusão, histórico, calendário e avisos valerem igual. A exceção é o "Desfazer" da ação rápida, que devolve os valores antigos sem passar pelas regras, para não recalculá-los.
- **Uma ação, uma transação.** Se o provedor falhar no meio, nada fica gravado e a API responde 503.
- **Tudo limitado à pessoa logada.** Título, lista ou entrada de outra pessoa respondem 404. Um id que vai para o endereço de um provedor é validado antes (`AddSerializer.media_id`).
- **Desfazer.** A ação rápida devolve um token assinado com o estado de antes e de depois. Só é aceito por 15 minutos e se nada mudou desde então. Acrescentar um título pode ser desfeito por 5 minutos.
- **No front**, as gravações passam por `app/changes.ts`, `app/record.ts` e `app/catalogue.ts`: a tela muda na hora quando o resultado é certo (nota, favorito, tags) e espera a resposta quando depende do servidor (status, ação rápida, adicionar).

## Sincronização dos streamings

Specs [0005](specs/0005-streaming-intake.md), [0006](specs/0006-netflix-file.md), [0007](specs/0007-sync-api.md), [0008](specs/0008-extension-base.md), [0009](specs/0009-extension-netflix.md) e [0022](specs/0022-extension-crunchyroll.md) (Crunchyroll). Toda fonte (o arquivo e a extensão) entrega a mesma lista a `streaming/intake.py`; dali em diante nada depende da fonte.

| Arquivo em `shelfaware/streaming/` | O que faz |
| --- | --- |
| `netflix_file.py` | Lê os dois arquivos da Netflix. O arquivo não é guardado |
| `intake.py` | Recebe os registros, descarta os repetidos, guarda como chegaram |
| `matching.py`, `tmdb_data.py`, `names.py` | Que título e que episódio é. Na dúvida, pergunta |
| `processing.py` | O trabalho em segundo plano: reconhecer, comparar com a biblioteca, gravar |
| `decisions.py` | O que a pessoa responde: confirmar, escolher, ignorar, desfazer, trazer de novo uma importação desfeita |
| `picks.py` | Que episódio é cada registro, quando quem diz é a pessoa: sugestões com o porquê, listas de série e de anime, a escolha lembrada |
| `summary.py` | O que a tela mostra. Só lê |
| `link.py` | Os navegadores ligados pela extensão: código, chave, partes de uma sincronização e estado de cada serviço |

A gravação continua em `actions.py` e `episodes.py`. Os endpoints estão em `api/sync.py`, e a tela em `frontend/src/routes/sync.tsx`, `components/sync/` e `app/sync.ts`.

**A tela** ([spec 0025](specs/0025-sync-screen-redesign.md)). Os cartões se filtram por mídia (`MEDIA` em `components/sync/services.ts`), e os painéis com mais de um caminho têm abas (`PanelTabs.tsx`). O histórico (`History.tsx`) junta as importações dos streamings com as do Yamtrack. A dúvida é respondida numa janela por importação (`ReviewDialog.tsx`), e o episódio é escolhido numa lista (`EpisodePicker.tsx` e `EpisodeList.tsx`).

**O histórico do Yamtrack** é guardado por nós (`ImportRecord`, `import_history.py`): o Celery apaga o resultado em 7 dias. A cópia é feita no `post_save` do resultado (`signals.py`) e nunca leva os argumentos da tarefa, que podem ter chaves. Uma tarefa nova de importação do Yamtrack precisa entrar em `SOURCES`.

**Uma escolha de episódio** fica em campos próprios do registro (`picked_*`): o que o serviço disse continua guardado. Ela só vale para aquele registro. Quando aponta para fora da própria série, é lembrada por título e temporada (`EpisodeChoice`) como **sugestão**: nada é gravado sem a pessoa confirmar.

**A extensão tem endereços e chave próprios** (`api/link.py` e `api/link_auth.py`). A chave só vale neles: a autenticação é declarada em cada view e nunca pode entrar em `DEFAULT_AUTHENTICATION_CLASSES`, ou abriria a API inteira. Um teste percorre todas as rotas para garantir isso. O servidor guarda só o resumo (digest) do código e da chave, e recusa campos que o formato não conhece, para que um cookie ou uma senha não tenham onde entrar.

**A extensão do navegador** fica em `extension/` ([README](../../extension/README.md)) e fala com a tela pela ponte que roda só na instância conectada: o outro lado é `frontend/src/app/extension.ts`, e os dois precisam mudar juntos. Os tipos da API saem do mesmo `openapi.yaml` (`npm run gen:api` em `extension/`). Ela reconhece a aba do Shelfaware pela marca `application-name` de `frontend/index.html` e lê o código do elemento com `data-shelfaware-code`.

**Um serviço de streaming** é uma pasta em `extension/src/services/` que cumpre o contrato de `types.ts`: quem está logado, o histórico do mais novo para o mais antigo e o endereço do login. Ligar, perfil, agenda, recusas, janela de login e cancelamento são de `background.ts` e valem para todos. O Firefox desliga o segundo plano parado há 30 s, mesmo com um pedido à rede em andamento: por isso a sincronização chama a API do navegador de tempos em tempos.

A Netflix (`netflix/`) e o Crunchyroll (`crunchyroll/`) dividem a fila de pedidos (`requests.ts`: um por vez, com 1 s entre eles). O Crunchyroll pede um passe temporário antes de ler: ele fica só na memória, vai só para o Crunchyroll e nunca para o Shelfaware.

Os testes usam um catálogo inventado no lugar do TMDB (`tests/streaming_base.py`). Arquivo real da Netflix ou histórico real de qualquer serviço, inteiro ou em parte, nunca vai para o repositório.

**O Letterboxd** ([spec 0023](specs/0023-letterboxd.md)) usa o mesmo caminho, com prévia, revisão e desfazer. O que é só dele fica em `shelfaware/letterboxd/`: ler o `.zip` (`reading.py`, `store.py`), reconhecer filmes (`recognise.py`), levar notas, favoritos, resenhas e a correção de datas (`extras.py`) e escrever o CSV que o Letterboxd importa (`writing.py`). Os endpoints estão em `api/letterboxd.py`. Um filme só marcado como visto entra sem data.

## Listas

[Spec 0026](specs/0026-lists-and-goals.md). O nome, a descrição, o dono, quem mais edita e os títulos continuam no app `lists` do Yamtrack (`CustomList`, `CustomListItem`), que não muda: as telas dele mostram as mesmas listas. O que é nosso fica em tabelas ligadas a essas (`ListDetails`, `ListSection`, `ListPlace`, `ListFavorite`, `ListCounted`). As regras estão em `shelfaware/lists.py`, os endpoints em `api/lists.py` (sob `lists/`), e as telas em `routes/lists.tsx`, `routes/list.tsx`, `components/lists/` e `app/lists.ts`.

- **Progresso não é guardado:** é calculado na leitura, para cada pessoa, a partir dos registros dela. Só o "Contar" vira linha (`ListCounted`).
- **Lista automática** não tem itens no banco (nas telas do Yamtrack aparece vazia).
- **Ritmo e previsão** são calculados no front (`components/lists/pace.ts`, função pura), com a data de hoje que o servidor manda.

## Música

[Spec 0024](specs/0024-music.md). Música não é um tipo de mídia do Yamtrack: tem tabelas próprias (`Music*`, `AlbumEntry`, `Track*` em `shelfaware/models.py`). Quem guarda status, datas, nota, anotação e tags é a **música** (`TrackEntry`, `TrackHearing`, `TrackTag`), que é também o cartão da biblioteca; estar na biblioteca é ter um `TrackEntry`. O álbum só guarda o coração e a edição escolhida: a nota dele é a média das músicas, calculada em `pages.py`. O código fica em `shelfaware/music/`, os endpoints em `api/music.py` (sob `music/`) e as telas em `frontend/src/components/music/` e nas rotas `music-*`.

- `musicbrainz.py` é o único que fala com o MusicBrainz: 1 pedido por segundo para a instância toda, User-Agent com o endereço do repositório (nunca um e-mail) e nova tentativa no 503. Cada pergunta roda numa linha própria, que continua depois de a página desistir: a tentativa seguinte entra nela ou acha a resposta no cache.
- `catalogue.py` grava artistas, álbuns e faixas, compartilhados por todos; `records.py` grava o que é de cada pessoa, com "Desfazer", de uma música ou de um álbum inteiro; `shelf.py` monta a biblioteca e a busca aproximada, e `pages.py`, as páginas.
- **Letra:** `lrclib.py` é o único que fala com o LRCLIB (pela `patience`, sem tocar no banco) e `lyrics.py` busca na primeira abertura, guarda na faixa e prefere a letra da própria pessoa. `lrc.py` lê as marcas de tempo (`[01:23.50]`) da letra. É sempre mostrada como texto puro.
- **Vídeo:** `video.py` tira o ID do endereço colado; só o ID é guardado (`TrackExtra`, junto com a letra própria, o que não põe a faixa na biblioteca). O YouTube só é contatado no clique.
- **Letra que acompanha o vídeo:** `frontend/src/components/music/player.ts` pergunta o tempo ao quadro do YouTube por `postMessage`, sem script dele na página. O YouTube não documenta essa conversa: se ela parar, a letra volta a ser só texto, sem erro na tela.
- Os testes usam um catálogo e um LRCLIB inventados (`tests/music_base.py`).

## Cores das lombadas

As cores saem da capa e ficam numa tabela própria (`ItemLook`). O Celery Beat procura, a cada 5 minutos, capas novas ou trocadas. Depois de uma importação grande, ou na primeira vez numa instância, dá para preencher tudo de uma vez:

```bash
uv run python src/manage.py compute_cover_colors          # no dev (com as variáveis do dev.sh)
docker exec yamtrack python manage.py compute_cover_colors   # na instância
```

## Durações

O Yamtrack não guarda quanto dura um filme ou um episódio nem quanto um jogo leva. O "Seu mês" e a barra dos jogos em "Continuar" precisam disso, então uma tabela própria (`ItemDuration`) é preenchida pelo Celery Beat a cada 5 minutos, em rodadas de até 60 s. Só o que é contado entra: filmes vistos, episódios e animes vistos, jogos em andamento ou pausados e o que está planejado (para a estimativa do Dashboard). Na primeira vez numa instância dá para preencher tudo de uma vez (cerca de 1.040 títulos levaram 7 minutos):

```bash
docker exec yamtrack python manage.py fetch_durations   # na instância
REDIS_URL=redis://127.0.0.1:6380 DJANGO_SETTINGS_MODULE=config.settings_shelfaware \
  uv run python src/manage.py fetch_durations           # no dev, com o dev.sh no ar
```

## Gêneros

O Dashboard conta títulos por gênero e estima o tempo dos planejados. O Yamtrack mostra os gêneros e o número de episódios, mas não guarda: a tabela `ItemInfo` é preenchida pela mesma tarefa das durações, no tempo que sobra da rodada. Para preencher de uma vez (cerca de 1.150 títulos levam uns 8 minutos):

```bash
docker exec yamtrack python manage.py fetch_info   # na instância
REDIS_URL=redis://127.0.0.1:6380 DJANGO_SETTINGS_MODULE=config.settings_shelfaware \
  uv run python src/manage.py fetch_info           # no dev, com o dev.sh no ar
```

## Desenvolvimento diário

Para desenvolver, **não é preciso reconstruir a imagem a cada mudança**. O script [scripts/dev.sh](../../scripts/dev.sh) roda o app direto na máquina, com recarga automática:

```bash
./scripts/dev.sh        # Yamtrack em http://127.0.0.1:8100, front novo em http://127.0.0.1:5173/app/; Ctrl+C encerra tudo
```

| O que muda | O que acontece |
| --- | --- |
| Arquivo Python (views, models, signals) | O `runserver` recarrega sozinho em 1 ou 2 segundos |
| Template ou override | Vale na próxima requisição (com `DEBUG=True` os templates não ficam em cache) |
| Task do Celery | Precisa reiniciar o script, o worker não recarrega |
| Model novo ou alterado | `uv run python src/manage.py makemigrations shelfaware`; o `migrate` roda ao reiniciar o script |
| Classe nova de CSS (Tailwind) | O script recompila sozinho se o CLI estiver instalado (`npm install -g tailwindcss @tailwindcss/cli`) |

O ambiente de desenvolvimento é **isolado da instância em uso**: banco próprio (`src/db/db.sqlite3`, vazio no início: crie uma conta pela tela de cadastro), Redis próprio (container `shelfaware-dev-redis`, porta 6380) e porta própria (8100). O isolamento do Redis importa: se o worker de desenvolvimento usasse o Redis da instância, ele poderia consumir tarefas dela. Para testar com dados reais, copie um backup do banco para `src/db/db.sqlite3` com o app parado (nunca aponte o dev para o `db/` da instância).

Fluxo sugerido para cada funcionalidade:

1. `./scripts/dev.sh` e programar vendo o resultado no navegador.
2. `uv run pytest src/shelfaware --ds=config.test_settings_shelfaware` e, no front, `npm test && npm run typecheck`.
3. Antes de mesclar, `./scripts/build-image.sh` e `docker compose up -d`, para confirmar que funciona na imagem real.

## Imagem Docker

A imagem publicada do Yamtrack (`ghcr.io/fuzzygrim/yamtrack`) não contém nada do fork. Para rodar o código próprio, a imagem é construída a partir do `main`, sem editar o `Dockerfile` do Yamtrack:

```bash
DOCKER_BUILD_NETWORK=host ./scripts/build-image.sh   # gera shelfaware:local
```

O script faz duas etapas: constrói a imagem base com o `Dockerfile` do Yamtrack (`yamtrack-base:local`) e depois aplica o [Dockerfile.shelfaware](../../Dockerfile.shelfaware). Ele compila o front num estágio Node (`npm ci` e `npm run build`, que inclui o typecheck), copia o build para a imagem, define `DJANGO_SETTINGS_MODULE=config.settings_shelfaware` e refaz o `collectstatic`. O entrypoint, o gunicorn e o celery respeitam essa variável (usam `setdefault`), então o `migrate` do container já aplica as migrations do fork. O `DOCKER_BUILD_NETWORK=host` só é necessário se o build não resolver DNS (VPN/NAT do Docker), como acontece na máquina de desenvolvimento.

Para usar a imagem no `docker-compose.override.yml` local, acrescente ao serviço `yamtrack`:

```yaml
    image: shelfaware:local
```

Depois de qualquer mudança no código, rode o script de novo e `docker compose up -d`.

Validado em 2026-12-22: imagem construída a partir do `main`, container saudável (`/health/`), migration do fork aplicada pelo entrypoint e páginas do canário respondendo (`/shelfaware/ping/`, cabeçalho `X-Shelfaware` na home, comentário do override no HTML). O teste rodou em rede, Redis e banco descartáveis, sem tocar na instância de uso.
