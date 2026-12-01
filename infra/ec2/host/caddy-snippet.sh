#!/usr/bin/env bash
# /etc/icaros/icaros.env 의 ICAROS_ORIGIN_SECRET 으로 caddy 매처 스니펫을 쓴다(호스트 root, 멱등).
# caddy 컨테이너는 caddy-data 볼륨을 /data 로 마운트한다. 비밀값은 명령행·로그에 남기지 않는다.
set -euo pipefail
ENV_FILE="${ICAROS_ENV_FILE:-/etc/icaros/icaros.env}"
OUT_DIR="${ICAROS_CADDY_DIR:-/var/lib/docker/volumes/caddy-data/_data/icaros}"
secret="$(sed -n 's/^ICAROS_ORIGIN_SECRET=\([A-Za-z0-9]\{32,128\}\)$/\1/p' "$ENV_FILE" | tail -n1)"
[[ -n "$secret" ]] || { echo "caddy-snippet: ICAROS_ORIGIN_SECRET 이 없거나 형식 오류" >&2; exit 1; }
install -d -m 0700 "$OUT_DIR"
tmp="$(mktemp "$OUT_DIR/.origin.XXXXXX")"
printf '@icaros_origin header X-Icaros-Origin "%s"\n' "$secret" >"$tmp"
chmod 0600 "$tmp"; mv -f "$tmp" "$OUT_DIR/origin.caddy"
echo "caddy-snippet: 갱신"
