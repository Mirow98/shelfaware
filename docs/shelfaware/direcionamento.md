# Direcionamento técnico

Decisões de arquitetura do Shelfaware e o motivo de cada uma. Os detalhes de execução ficam em [fluxo-do-fork.md](fluxo-do-fork.md) (sincronização) e [organizacao-do-codigo.md](organizacao-do-codigo.md) (onde o código entra). Cada decisão tem um status: **decidida**, **a decidir** ou **adiada**.

## 1. Base: Yamtrack estável · decidida

O Shelfaware parte do Yamtrack e acompanha **só as versões estáveis** (tags `vX.Y.Z`), nunca o `dev`.

- **Por quê:** a instância é usada por mim e por amigos. O `dev` traz migrations ainda não publicadas, e mesclar o `dev` uma vez impede voltar ao trilho estável sem reescrever o histórico.
- **Consequência:** novidades do upstream chegam com atraso, a cada versão publicada.

## 2. Backend: estender o Yamtrack, nunca editá-lo · decidida

Todo o código próprio fica no app `src/shelfaware/` e em módulos `config/*_shelfaware.py`. Modelos novos se ligam aos do Yamtrack por chave estrangeira. Nunca criar migrations nem campos nos apps do Yamtrack.

- **Por quê:** cada arquivo do Yamtrack editado vira conflito na próxima sincronização.
- **Validado:** o esqueleto em `src/shelfaware/` passou na suíte completa do Yamtrack e num ensaio de mesclagem do `upstream/dev`, com um único conflito no `.gitignore` (ver [organizacao-do-codigo.md](organizacao-do-codigo.md#validação)).

## 3. Interface: os templates do Yamtrack ficam intocados · decidida

A interface atual do Yamtrack (templates Django + HTMX + Alpine.js + Tailwind) continua servindo as funções que já existem: busca, listas, calendário, estatísticas, importações, configurações. **O fork não edita nem copia esses templates.** Overrides ficam restritos a ajustes mínimos de identidade, se algum for indispensável.

- **Por quê:** a interface é a parte do Yamtrack que mais muda. Na v0.26.3 nenhum dos 74 templates tem tradução. No `dev`, que será a próxima versão, 48 templates passam a usar `{% trans %}` e 51 foram reescritos (+1026/−804 linhas). Qualquer template editado ou copiado pelo fork entraria em conflito pesado nessa sincronização, e as cópias integrais ficariam desatualizadas sem aviso.
- **Consequência aceita:** as melhorias de interface do upstream continuam chegando, mas só nas telas do Yamtrack. As telas novas do Shelfaware não as herdam.

## 4. Funcionalidades novas nascem num front separado · decidida (stack a decidir)

As funcionalidades novas do Shelfaware ganham uma interface própria, num projeto separado em `frontend/`, que conversa com o servidor por API.

- **Por quê:**
  - Liberdade de design e de stack, sem amarras dos templates do Yamtrack.
  - Experiência de desenvolvimento com hot reload de verdade (HMR).
  - Internacionalização própria, independente do fluxo de tradução do Yamtrack (Crowdin).
  - Quase nenhum conflito de interface nas sincronizações.
- **Migração gradual, não reescrita:** as telas do Yamtrack continuam funcionando. Cada funcionalidade nova é uma tela do front novo. Telas do Yamtrack só são refeitas no front novo se e quando houver motivo. A primeira funcionalidade serve de piloto: se o modelo não funcionar, o custo foi uma tela.
- **Convivência:** o front novo é servido pelo próprio Django num caminho próprio (por exemplo `/app/`), com a mesma conta e o mesmo login. Navegar entre as telas do Yamtrack e as do Shelfaware deve ser possível nos dois sentidos.

## 5. API própria no app `shelfaware` · decidida (ferramenta a decidir)

O front novo usa endpoints próprios, em `src/shelfaware/`, que leem os modelos do Yamtrack e os do fork.

- **Por quê:** a v0.26.3 não tem API REST. A API do Yamtrack existe só no `dev` (35 commits, ainda não publicada) e pode mudar até sair. Endpoints próprios dependem apenas dos modelos, e mudanças neles aparecem nos testes a cada sincronização.
- **Custo:** a biblioteca de API (Django REST Framework, django-ninja ou outra) é uma dependência nova no `pyproject.toml` e no `uv.lock`, um ponto de contato a registrar em [organizacao-do-codigo.md](organizacao-do-codigo.md#pontos-de-contato).
- **Revisitar:** quando a API do Yamtrack for publicada numa versão estável, avaliar se vale usar parte dela em vez de duplicar.

## 6. Preparado para desktop, sem construir agora · adiada

Um app desktop (Tauri ou Electron) fica para depois. No meio-tempo, o site já é um PWA instalável (manifest e service worker do Yamtrack), que abre numa janela própria no Linux, no Windows e no celular, sem nenhum custo de distribuição.

Para que empacotar depois seja simples, o front novo segue estas regras desde o início:

1. É um projeto separado, que gera arquivos estáticos e não depende de templates do Django.
2. Fala com o servidor só por API, com a URL do servidor configurável.
3. Aceita autenticação por token, além do cookie de sessão do navegador (uma casca desktop tem outra origem).
4. Não usa recursos que só existem no navegador comum.

- **Custos conhecidos de um app desktop:** um build por sistema operacional (CI), assinatura de código no Windows para evitar o aviso do SmartScreen, e atualização automática. Como o servidor é compartilhado com amigos, o app seria sempre um cliente dele, nunca uma instalação autônoma.

## 7. Stack · decidida

Baseada na entrevista de produto de 2026-12-22 ([visao.md](visao.md#ideias-de-evolução)): uso em celular e computador, identidade visual forte, experiência prévia com React, sem necessidade de offline, VPS a longo prazo, e a meta de substituir toda a interface do Yamtrack aos poucos.

### Front (`frontend/`)

| Camada | Escolha | Por quê |
| --- | --- | --- |
| Base | **React + TypeScript + Vite** (SPA) | Experiência prévia com React. O Vite gera arquivos estáticos com HMR no desenvolvimento, e os mesmos arquivos servem no Django (`/app/`), num PWA e numa casca Tauri/Electron. **Sem Next.js:** a instância é privada (sem SEO), e SSR exigiria um servidor Node a mais no deploy e atrapalharia o empacotamento desktop. |
| Rotas | **TanStack Router** | Rotas tipadas, carregamento de dados por rota. |
| Dados do servidor | **TanStack Query** | Cache, revalidação e mutações: o app é quase todo leitura e escrita na API. |
| Cliente da API | **openapi-typescript + openapi-fetch** | Tipos gerados do schema OpenAPI do backend: uma mudança na API que quebra o front aparece na compilação. |
| Estilo | **Tailwind CSS v4 + shadcn/ui (sobre Radix)** | O shadcn copia o código dos componentes para o projeto, então dá para redesenhar tudo para uma identidade própria. O Radix cuida de acessibilidade e de teclado. |
| Animação | **Motion** (ex-Framer Motion) | Transições e animações para a identidade visual e a retrospectiva. |
| Gráficos | **Recharts** para o comum, **visx** para as peças sob medida da retrospectiva | Gráficos padrão rápidos, e liberdade total onde o visual importa. |
| Tradução | **react-i18next** (pt-BR e en) | Independente do fluxo de tradução do Yamtrack. |
| PWA | **vite-plugin-pwa**, só manifest e instalação | Sem offline (não é requisito). |
| Testes | **Vitest + Testing Library**; **Playwright** para ponta a ponta | O Yamtrack já usa Playwright. |

### Backend (`src/shelfaware/`)

| Camada | Escolha | Por quê |
| --- | --- | --- |
| API | **Django REST Framework + drf-spectacular** | É a mesma dupla que o Yamtrack adotou no `dev` (`djangorestframework~=3.17`, `drf-spectacular~=0.29`). Quando a API dele sair numa versão estável, as dependências coincidem (o ponto de contato no `pyproject.toml` some) e dá para reaproveitar serializers e autenticação. O drf-spectacular gera o OpenAPI que alimenta os tipos do front. |
| Autenticação | **allauth headless** (já instalado: django-allauth 65.16) | Sessão por cookie no navegador e token para app desktop, com o mesmo login e os mesmos provedores sociais que o Yamtrack já configura. |
| Tarefas | **Celery** (já existe) | Importação de scrobbles, retrospectivas e recomendações em segundo plano. |
| Banco | SQLite agora; **PostgreSQL antes da VPS** ou da importação de histórico de escuta | Scrobbles geram dezenas de milhares de linhas por pessoa, com escrita concorrente do Celery. O Yamtrack já suporta Postgres (`DB_HOST`, `docker-compose.postgres.yml`). |

### Música (domínio novo)

| Parte | Escolha | Por quê |
| --- | --- | --- |
| Catálogo | **MusicBrainz + Cover Art Archive** | Abertos, sem chave, adequados a self-hosted. Limite de 1 requisição por segundo, então metadados ficam em cache no banco. |
| Histórico de escuta | **Last.fm** como fonte principal; **Spotify** opcional | O Last.fm guarda o histórico completo (importação inicial e contínua) e devolve os IDs do MusicBrainz. O Spotify expõe só as últimas 50 escutas, então exigiria coleta periódica. Ele pode enviar scrobbles para o Last.fm por conta própria. |
| Modelos | Próprios, no app `shelfaware` (artista, álbum, faixa, avaliação de álbum, escuta) | Não dá para adicionar música aos tipos de mídia do Yamtrack sem editar o código dele (decisão 2). |

### Recomendações

Começar pelas sugestões dos próprios provedores (TMDB, IGDB, Last.fm/MusicBrainz para artistas parecidos), filtradas pelo que já foi consumido e ponderadas pelas suas notas. Um algoritmo próprio só depois, quando houver dados.

### Ordem de execução (revisada em 2026-12-22)

Depois do mock da interface, a implementação passou a ser por fatias. Cada fatia tem uma spec curta em [specs/](specs/), é implementada, usada com dados reais e ajustada antes da próxima.

0. **Setup** (concluído): Vite + React servido pelo Django em `/app/`, login pelo allauth headless, um endpoint DRF com cliente tipado, HMR e a imagem Docker.
1. **Base:** identidade visual, navegação, login, peças comuns e estante ([spec 0001](specs/0001-front-base.md)).
2. **Biblioteca:** busca, filtros, tags e ações nos cards.
3. **Detalhes:** filme e jogo, depois série e anime.
4. **Início:** Seu mês, Continuar, lançamentos e Personalizar.
5. **Dashboard e Calendário.**
6. **Recomendações e Em alta.**

As telas do Yamtrack continuam funcionando enquanto a tela nova não existe. Música entra depois.

A modelagem de música (contagem de escutas por mês em vez de uma linha por escuta, por exemplo) e a necessidade do PostgreSQL se decidem na spec da música.

## Histórico

| Data | Mudança |
| --- | --- |
| 2026-12-22 | Documento criado: decisões 1 a 6 e itens em aberto da 7 |
| 2026-12-22 | Proposta de stack (7) a partir da entrevista de produto |
| 2026-12-22 | Stack aprovada; ordem: setup, casca, Estatísticas, demais telas |
| 2026-12-22 | Mock da interface aprovado como referência; a ordem passou a ser por fatias, com a Biblioteca antes das Estatísticas |
