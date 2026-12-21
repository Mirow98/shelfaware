# Fase 1 — Testando o Yamtrack

Antes de mudar qualquer coisa, a ideia é usar o Yamtrack **como ele é**, para entender o que já atende e o que falta. Este guia diz como subir o app e o que avaliar.

## Opção A: testar sem instalar nada

O upstream mantém uma demo pública: <https://yamtrack.fuzzygrim.com> (usuário `demo`, senha `demo`). Serve para um primeiro contato. Os dados lá são compartilhados, então não use para avaliar o uso real.

## Opção B: Docker (o mais próximo de um deploy real)

> Docker não está instalado nesta máquina hoje. No Arch: `sudo pacman -S docker docker-compose` e `sudo systemctl enable --now docker`.

Na raiz do repositório:

1. Crie um `docker-compose.override.yml` (ignorado pelo git) com seus valores, sem editar o `docker-compose.yml` versionado:

   ```bash
   cat > docker-compose.override.yml <<EOF
   services:
     yamtrack:
       environment:
         - TZ=America/Sao_Paulo
         - SECRET=$(openssl rand -hex 32)
   EOF
   ```

2. Suba os containers (o Compose aplica o override automaticamente):

   ```bash
   docker compose up -d
   ```

3. Abra <http://localhost:8000> e crie uma conta pela tela de cadastro.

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

# .env na raiz do repositório (não é versionado)
cat > .env <<'EOF'
SECRET=troque-por-um-valor-aleatorio
DEBUG=True
TZ=America/Sao_Paulo
EOF

cd src
uv run manage.py migrate
uv run manage.py compilemessages
cd ..
uvx honcho -e /dev/null start   # web + celery + tailwind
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
