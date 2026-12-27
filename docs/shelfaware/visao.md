# Shelfaware — Visão do projeto

## Em uma frase

Um tracker de mídia **self-hosted**, para uso pessoal e de um pequeno grupo de amigos, que reúne em um só lugar o registro (log), o acompanhamento (tracking) e a avaliação de filmes, séries, anime, mangá, jogos, livros, quadrinhos e board games.

## Origem

A ideia vem de serviços como:

| Serviço | O que inspira |
| --- | --- |
| [Letterboxd](https://letterboxd.com/) | Diário de filmes, reviews, notas e o aspecto social entre amigos |
| [Backloggd](https://backloggd.com/) | Backlog e log de jogos, com status e histórico |
| [Simkl](https://simkl.com/) | Tracking unificado de vários tipos de mídia e sincronização automática |

Em vez de começar do zero, o Shelfaware é um **fork do [Yamtrack](https://github.com/FuzzyGrim/Yamtrack)**, criado por [FuzzyGrim](https://github.com/FuzzyGrim). O Yamtrack já cobre a maior parte da base desejada: vários tipos de mídia, multiusuário, histórico de ações, listas colaborativas, calendário, importação de outros serviços e integração com Jellyfin, Plex e Emby. Os créditos e a licença estão em [NOTICE.md](../../NOTICE.md).

## Objetivos

1. **Ter um lugar único e próprio** para registrar tudo o que consumo, com os dados sob meu controle (self-hosted).
2. **Compartilhar com amigos** em uma única instância, cada um com sua conta.
3. **Partir do Yamtrack e evoluir aos poucos**, adicionando o que falta para o uso que imagino (ver [Ideias](#ideias-de-evolucao)).
4. **Continuar recebendo melhorias do upstream** enquanto fizer sentido, mantendo as mudanças próprias isoladas e fáceis de rebasear/mesclar.

## Público

- Eu (uso principal).
- Um grupo pequeno de amigos convidados.
- **Não** é um serviço público aberto a cadastro. Isso também importa pelos termos dos provedores de dados, que costumam limitar o uso ao não comercial. O AniList vai além: [proíbe o uso da API em rastreadores de anime e mangá](https://github.com/AniList/docs/blob/master/docs/guide/terms-of-use.md), sem exceção para instâncias próprias. Por isso o calendário de animes, que no Yamtrack o consulta, aqui usa o TVDB e o MyAnimeList ([spec 0019](specs/0019-anime-calendar-source.md)).

## Fora do escopo (por enquanto)

- Ser um serviço público ou comercial.
- Funções sociais (feed de amigos, curtidas, comentários): fora por enquanto, decisão da entrevista de 2026-12-22.
- Reescrever o backend do Yamtrack ou trocar a stack do servidor (Django + Celery + Redis). A interface, por outro lado, será substituída aos poucos ([direcionamento.md](direcionamento.md)).
- Competir em escala com os serviços que inspiram o projeto.

## Fases

| Fase | Objetivo | Status |
| --- | --- | --- |
| 0. Fork e docs | Fork criado, créditos preservados, objetivo documentado | Concluída |
| 1. Avaliação | Rodar o Yamtrack como está, usar no dia a dia e anotar lacunas ([guia](testando-o-yamtrack.md)) | Concluída: a biblioteca em uso está na instância própria |
| 2. Ajustes de base | Identidade própria (nome, logo), configuração de deploy para mim e amigos | Identidade e instância própria concluídas ([spec 0001](specs/0001-front-base.md)). Para amigos falta: HTTPS, PostgreSQL antes da VPS e os problemas de várias contas |
| 3. Novas funcionalidades | Implementar as ideias priorizadas na fase 1 | Em andamento (ver abaixo) |

Estado em 2026-12-26. Cada entrega tem a sua spec em [specs/](specs/).

## Ideias de evolução

As decisões técnicas (base estável, front separado para as funcionalidades novas, API própria) estão em [direcionamento.md](direcionamento.md).

Lista aberta, para preencher e priorizar depois da fase de avaliação. Cada ideia aprovada vira uma spec em `docs/shelfaware/specs/`.

Levantadas na entrevista de produto de 2026-12-22, em ordem de prioridade:

- [ ] **Perfil e retrospectiva:** estatísticas ricas e "retrospectiva do ano" (estilo Spotify Wrapped / Letterboxd Year in Review) sobre filmes, séries, anime, jogos e música. *Dashboard com a retrospectiva do ano entregue (spec 0010); falta música (parte C da spec 0024).*
- [ ] **Música (domínio novo, o Yamtrack não tem):** busca e páginas de álbum/artista, avaliação e review de álbuns, e histórico de escuta importado automaticamente (scrobble via Last.fm/Spotify), com estatísticas. *[Spec 0024](specs/0024-music.md): a base (busca, páginas, notas, biblioteca), a letra e o vídeo estão feitos; faltam o histórico do Spotify e a descoberta.*
- [x] **Sugestões e recomendações:** o que assistir, jogar ou ouvir a seguir, a partir do que já foi consumido e avaliado. *Descobrir, para filmes, séries, anime e jogos (spec 0011).*
- [ ] **Registro em dois níveis:** status/progresso por item (como o Yamtrack já faz) e, opcionalmente, um diário de entradas com data, nota e review (rewatch gera nova entrada). Verificar na fase 1 o quanto o "journal" do Yamtrack já cobre.
- [ ] **Registro automático:** Jellyfin/Plex/Emby e Steam (o Yamtrack já tem integrações) e Spotify/Last.fm (novo). *Steam (spec 0015), Netflix (spec 0009) e Crunchyroll (spec 0022) entregues, os dois últimos ainda em teste com a conta real; falta o Spotify (arquivo de histórico, spec 0024).*
- [ ] **Interface própria:** com o tempo, substituir toda a interface do Yamtrack por um front com identidade visual forte, migrando tela a tela ([direcionamento.md](direcionamento.md)). *Em andamento: as telas do dia a dia já estão no front novo.*

Perfil de uso que orienta as decisões:

| Aspecto | Resposta |
| --- | --- |
| Dispositivos | Celular e computador, com peso parecido |
| Mídias prioritárias | Filmes e séries, jogos, anime, música (mangá, livros, quadrinhos e board games seguem como no Yamtrack) |
| Social | Nenhum por enquanto (cada um com sua conta) |
| Offline | Não precisa |
| Hospedagem | Local por enquanto; VPS a longo prazo |

Perguntas a responder durante a avaliação:

- O que falta do lado **social** (feed de amigos, reviews visíveis, comparação de notas), no estilo Letterboxd?
- O fluxo de **log diário** (registrar "assisti hoje" com nota e review) é rápido o suficiente?
- O **backlog de jogos** atende ao que o Backloggd oferece (plataformas, tempo jogado, "jogando agora")?
- A **importação** do que já tenho em outros serviços funciona bem?
