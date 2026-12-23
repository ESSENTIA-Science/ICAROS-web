#!/bin/sh
# compose.dev.yaml 의 web 컨테이너 안에서 실행된다. 직접 실행하지 않는다.
set -eu
cd /app
want="$(sha256sum package-lock.json | cut -d' ' -f1)"
if [ "$(cat node_modules/.icaros-lock-sha256 2>/dev/null || true)" != "$want" ]; then
  echo "Installing dependencies inside the container (npm ci)..."
  npm ci --no-audit --no-fund
  echo "$want" > node_modules/.icaros-lock-sha256
fi
echo "Building the snapshot from the local database (placeholder media)..."
node scripts/build-web-local.mjs
export ICAROS_SNAPSHOT=/app/docs/.local/local-public-snapshot.json
ICAROS_SNAPSHOT_SHA256="$(cat "$ICAROS_SNAPSHOT.sha256")"
export ICAROS_SNAPSHOT_SHA256
cd apps/web
exec ../../node_modules/.bin/next dev --port 4200 --hostname 0.0.0.0
