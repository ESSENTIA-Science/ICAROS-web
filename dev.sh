#!/usr/bin/env bash
# ICAROS 로컬 개발 환경: 로컬 PostgreSQL(운영 클론)과 Next dev 서버를 compose 프로젝트 icaros-dev 하나로 띄운다.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"
COMPOSE=(docker compose -f compose.dev.yaml)

case "${1:-up}" in
  --help|-h)
    cat <<'HELP'
Usage: ./dev.sh [up|down|logs]

  up    (default) Start the local DB (127.0.0.1:5435) and the Next dev server.
        Site: http://127.0.0.1:4200/   Ctrl+C stops the web server; the DB keeps running.
  down  Stop and remove the containers. Volumes (DB data, node_modules) are kept.
  logs  Follow the web container logs.

The site reads a snapshot built from the local DB. Media is replaced by placeholder
files from apps/web/public; production storage is not read. scripts/dev-seed.sql fills
local-only display values (position titles, a sponsor list, a mission PDF).
DEV_YOUTUBE_ID=<11 chars> ./dev.sh also sets the home, latest mission and first vehicle video.

The DB must already hold the restored clone with migrations 014 and 015 applied.
The static preview with the local API and CMS is ./dev-static.sh.
HELP
    exit 0 ;;
  down) exec "${COMPOSE[@]}" down ;;
  logs) exec "${COMPOSE[@]}" logs -f web ;;
  up) ;;
  *) echo "Unknown argument. Run ./dev.sh --help" >&2; exit 2 ;;
esac

youtube_id="${DEV_YOUTUBE_ID:-}"
if [[ -n "$youtube_id" && ! "$youtube_id" =~ ^[A-Za-z0-9_-]{11}$ ]]; then
  echo "DEV_YOUTUBE_ID must be an 11-character YouTube video ID." >&2
  exit 2
fi

holder="$(docker ps --filter publish=4200 --format '{{.Names}}')"
if [[ -n "$holder" && "$holder" != "icaros-web-dev" ]]; then
  echo "Port 4200 is used by container $holder. Stop it and retry." >&2
  exit 1
fi
if [[ -z "$holder" ]] && lsof -nP -iTCP:4200 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 4200 is already in use. Stop that process and retry." >&2
  exit 1
fi

"${COMPOSE[@]}" up -d --wait db
missing="$(docker exec icaros-db psql -U icaros -d icaros -Atc "select count(*) from (values ('missions','youtube_id'),('rockets','youtube_id'),('members','position_title')) v(t,c)
  where not exists (select 1 from information_schema.columns where table_schema='icaros' and table_name=v.t and column_name=v.c)")"
if [[ "$missing" != "0" ]]; then
  echo "The local DB lacks migrations 014/015. Apply them from ICAROS-api: npm run db:migrate -- --local --apply" >&2
  exit 1
fi
docker exec -i icaros-db psql -X -q -U icaros -d icaros -v youtube_id="$youtube_id" -f - < scripts/dev-seed.sql

echo
echo "Site: http://127.0.0.1:4200/  (first run installs dependencies; Ctrl+C stops the web server)"
exec "${COMPOSE[@]}" up --force-recreate --no-deps --abort-on-container-exit web
