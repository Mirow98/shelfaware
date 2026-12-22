#!/bin/sh
# Ambiente de desenvolvimento do Shelfaware, com recarga automática:
#   - runserver recarrega ao salvar arquivos Python ou templates;
#   - Redis, banco (src/db/) e porta próprios, isolados da instância em uso;
#   - worker do Celery (precisa ser reiniciado para pegar mudanças em tasks);
#   - watcher do Tailwind do Yamtrack, se o CLI estiver instalado;
#   - front novo (frontend/) no Vite, com HMR, em http://127.0.0.1:5173/app/.
# Uso: ./scripts/dev.sh         (Ctrl+C encerra tudo)
set -eu
cd "$(dirname "$0")/.."

PORT="${DEV_PORT:-8100}"
REDIS_PORT="${DEV_REDIS_PORT:-6380}"
REDIS_NAME=shelfaware-dev-redis

# Redis exclusivo do desenvolvimento (porta diferente da usada pela instância).
if [ "$(docker ps -q -f name="^${REDIS_NAME}$")" = "" ]; then
  if [ "$(docker ps -aq -f name="^${REDIS_NAME}$")" != "" ]; then
    docker start "$REDIS_NAME" >/dev/null
  else
    docker run -d --name "$REDIS_NAME" -p "127.0.0.1:${REDIS_PORT}:6379" redis:8-alpine >/dev/null
  fi
fi

export DJANGO_SETTINGS_MODULE=config.settings_shelfaware
export REDIS_URL="redis://127.0.0.1:${REDIS_PORT}"
export DEBUG=True
export TZ="${TZ:-America/Sao_Paulo}"

uv run python src/manage.py migrate --noinput

PIDS=""
cleanup() { [ -z "$PIDS" ] || kill $PIDS 2>/dev/null || true; }
trap cleanup EXIT INT TERM

uv run celery --workdir src -A config worker --beat --loglevel INFO --without-mingle --without-gossip &
PIDS="$!"

if command -v tailwindcss >/dev/null 2>&1; then
  tailwindcss --input ./static/css/input.css --output ./static/css/main.css --watch --cwd ./src/ &
  PIDS="$PIDS $!"
else
  echo "(tailwindcss não instalado: o CSS não será recompilado. npm install -g tailwindcss @tailwindcss/cli)"
fi

if [ -d frontend/node_modules ]; then
  (cd frontend && DJANGO_DEV_URL="http://127.0.0.1:${PORT}" npm run -s dev) &
  PIDS="$PIDS $!"
  FRONT="  |  front novo (HMR): http://127.0.0.1:5173/app/"
else
  FRONT="  |  front novo: rode 'cd frontend && npm install' para ativar"
fi

echo "Yamtrack/Django (dev): http://127.0.0.1:${PORT}${FRONT}"
echo "Banco: src/db/db.sqlite3  |  Redis: ${REDIS_PORT}"
uv run python src/manage.py runserver "127.0.0.1:${PORT}"
