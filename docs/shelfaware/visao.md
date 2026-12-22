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
- **Não** é um serviço público aberto a cadastro. Isso também importa por licença de dados: o AniList, por exemplo, permite uso em instâncias self-hosted, mas não em instâncias abertas ao público.

## Fora do escopo (por enquanto)

- Ser um serviço público ou comercial.
- Reescrever o Yamtrack ou trocar a stack (Django + Celery + Redis + Tailwind).
- Competir em escala com os serviços que inspiram o projeto.

## Fases

| Fase | Objetivo | Status |
| --- | --- | --- |
| 0. Fork e docs | Fork criado, créditos preservados, objetivo documentado | Concluída |
| 1. Avaliação | Rodar o Yamtrack como está, usar no dia a dia e anotar lacunas ([guia](testando-o-yamtrack.md)) | A seguir |
| 2. Ajustes de base | Identidade própria (nome, logo), configuração de deploy para mim e amigos | Pendente |
| 3. Novas funcionalidades | Implementar as ideias priorizadas na fase 1 | Pendente |

## Ideias de evolução

As decisões técnicas (base estável, front separado para as funcionalidades novas, API própria) estão em [direcionamento.md](direcionamento.md).

Lista aberta, para preencher e priorizar depois da fase de avaliação. Cada ideia aprovada vira uma spec em `docs/shelfaware/specs/`.

- [ ] _(a definir)_

Perguntas a responder durante a avaliação:

- O que falta do lado **social** (feed de amigos, reviews visíveis, comparação de notas), no estilo Letterboxd?
- O fluxo de **log diário** (registrar "assisti hoje" com nota e review) é rápido o suficiente?
- O **backlog de jogos** atende ao que o Backloggd oferece (plataformas, tempo jogado, "jogando agora")?
- A **importação** do que já tenho em outros serviços funciona bem?
