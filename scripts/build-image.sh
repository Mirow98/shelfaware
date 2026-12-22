#!/bin/sh
# Constrói a imagem do Shelfaware: primeiro a base (Dockerfile do Yamtrack),
# depois a camada do fork (Dockerfile.shelfaware). Roda na raiz do repositório.
set -eu
cd "$(dirname "$0")/.."

TAG="${1:-shelfaware:local}"
# Se o build não resolver DNS (VPN/NAT), use: DOCKER_BUILD_NETWORK=host ./scripts/build-image.sh
NET="${DOCKER_BUILD_NETWORK:-default}"
VERSION="$(git describe --tags --always --dirty 2>/dev/null || echo dev)"

docker build --network "$NET" --build-arg VERSION="$VERSION" -t yamtrack-base:local .
docker build --network "$NET" -f Dockerfile.shelfaware --build-arg BASE_IMAGE=yamtrack-base:local -t "$TAG" .
echo "Imagem $TAG construída (versão $VERSION)."
