# Fase 1 — Testando o Yamtrack

Antes de mudar qualquer coisa, a ideia é usar o Yamtrack **como ele é**, para entender o que já atende e o que falta. Este guia diz como subir o app e o que avaliar.

## Opção A: testar sem instalar nada

O upstream mantém uma demo pública: <https://yamtrack.fuzzygrim.com> (usuário `demo`, senha `demo`). Serve para um primeiro contato. Os dados lá são compartilhados, então não use para avaliar o uso real.

## Opção B: Docker (o mais próximo de um deploy real)

Na raiz do repositório:

1. Crie o `.env` a partir do modelo e preencha os valores (o `.env` é ignorado pelo git e guarda todos os segredos):

   ```bash
   cp .env.example .env
   chmod 600 .env
   sed -i "s/^SECRET=$/SECRET=$(openssl rand -hex 32)/" .env   # gera a SECRET
   ```

   Chaves de importação (Steam, Simkl) e chaves próprias de API (IGDB etc.) também vão no `.env`.

2. Crie um `docker-compose.override.yml` (ignorado pelo git) para ajustes locais, sem editar o `docker-compose.yml` versionado. Ele não deve conter segredos, só apontar para o `.env`:

   ```yaml
   services:
     yamtrack:
       env_file: .env
       environment:
         - TZ=America/Sao_Paulo
         # environment tem prioridade sobre env_file e o docker-compose.yml define
         # SECRET=longstring, por isso SECRET é repassado explicitamente:
         - SECRET=${SECRET:?defina SECRET no .env}
   ```

3. Suba os containers (o Compose aplica o override automaticamente):

   ```bash
   docker compose up -d
   ```

4. Abra <http://localhost:8000> e crie uma conta pela tela de cadastro.

Esse modo usa a imagem publicada pelo upstream (`ghcr.io/fuzzygrim/yamtrack`), não o código deste fork. O banco SQLite fica em `./db`, também ignorado pelo git.

Para parar: `docker compose down`.

## Opção C: a partir do código (necessária para desenvolver)

Pré-requisitos: [uv](https://docs.astral.sh/uv/) (já instalado), Redis, Tailwind CLI e gettext (`msgfmt`, já instalado).

```bash
# Redis (sem Docker, no Arch)
sudo pacman -S valkey && sudo systemctl start valkey   # compatível com Redis, porta 6379

# Tailwind
npm install -g tailwindcss @tailwindcss/cli

# Dependências Python
uv sync

# .env na raiz do repositório (não é versionado): o mesmo da opção B.
# Se ainda não existir: cp .env.example .env e preencha a SECRET.
# Para desenvolver, exporte DEBUG só no terminal, sem gravar no .env
# (o .env também vai para o container Docker):
export DEBUG=True TZ=America/Sao_Paulo

cd src
uv run manage.py migrate
uv run manage.py compilemessages
cd ..
uvx honcho -e /dev/null start   # web + celery + tailwind (forma do upstream)
# No fork, prefira ./scripts/dev.sh: Redis, banco e porta próprios (ver organizacao-do-codigo.md)
```

O app fica em <http://localhost:8000>. As chaves de API (TMDB, MAL, IGDB etc.) têm valores padrão; para uso contínuo vale criar as suas, principalmente IGDB (jogos), que tem limite baixo. Detalhes em [env-variables.md](../env-variables.md) e no guia de desenvolvimento do upstream, [development.md](../development.md).

## O que avaliar

Use por alguns dias com mídia real. Para cada item, anote em [Ideias de evolução](visao.md#ideias-de-evolucao) o que faltou ou incomodou.

### Tracking e log
- [ ] Buscar e adicionar um filme, uma série, um anime, um jogo e um livro
- [ ] Marcar episódios de uma temporada como assistidos
- [ ] Registrar nota, status, datas, rewatch e notas pessoais
- [ ] Ver o histórico de ações de um item
- [ ] Criar uma entrada manual (mídia que as APIs não encontram)

### Organização
- [ ] Criar uma lista pessoal e convidar outro usuário para colaborar
- [ ] Ver o calendário de lançamentos e assinar o `.ics`
- [ ] Ver as estatísticas

### Dados existentes
- [ ] Importar de Trakt, Simkl, MyAnimeList ou AniList (o que eu já usar)
- [ ] Exportar para CSV e importar de volta

### Multiusuário (amigos)
- [ ] Criar uma segunda conta e ver o que um usuário enxerga do outro
- [ ] Avaliar o que falta do lado social em relação ao Letterboxd e ao Backloggd

### Integrações (se aplicável)
- [ ] Jellyfin, Plex ou Emby registrando automaticamente o que foi assistido
- [ ] Notificações via Apprise (Discord, Telegram, ntfy...)

## Ao final da fase

- Ideias listadas e priorizadas em [visao.md](visao.md).
- Decisão sobre como hospedar para os amigos (servidor, domínio, reverse proxy, SQLite ou PostgreSQL).
