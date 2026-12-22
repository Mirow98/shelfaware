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

## 7. Stack do front novo · a decidir

Depende das funcionalidades levantadas na entrevista de produto. Pontos a definir:

- Framework (React, Vue, Svelte…) e linguagem (TypeScript ou não).
- Biblioteca de componentes e estilo (Tailwind, que o Yamtrack já usa, ou outra).
- Biblioteca de API no backend (item 5) e formato de autenticação (item 6.3).
- Primeira funcionalidade, que será o piloto (item 4).

## Histórico

| Data | Mudança |
| --- | --- |
| 2026-12-22 | Documento criado: decisões 1 a 6 e itens em aberto da 7 |
