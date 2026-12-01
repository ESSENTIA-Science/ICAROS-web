#!/usr/bin/env bash
# ICAROS 사이트 블록을 /etc/essentia/Caddyfile 에 붙인다(호스트 root, 멱등). 실패하면 백업으로 되돌린다.
set -euo pipefail
CADDYFILE=/etc/essentia/Caddyfile
BLOCK=/opt/icaros/caddy/icaros.caddy
MARK_BEGIN="# >>> icaros managed block (caddy-apply.sh)"
MARK_END="# <<< icaros managed block"
backup="$CADDYFILE.bak-icaros-$(date +%Y%m%d%H%M%S)"
cp -p "$CADDYFILE" "$backup"
tmp="$(mktemp)"
# 기존 관리 구간을 지우고 새 블록을 끝에 붙인다.
sed "/^$MARK_BEGIN\$/,/^$MARK_END\$/d" "$CADDYFILE" >"$tmp"
{ printf '\n%s\n' "$MARK_BEGIN"; cat "$BLOCK"; printf '%s\n' "$MARK_END"; } >>"$tmp"
restore() { cp -p "$backup" "$CADDYFILE"; docker exec caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true; echo "caddy-apply: 백업으로 복구($backup)" >&2; exit 1; }
# 마운트된 단일 파일은 inode 를 유지해야 컨테이너가 본다 → 내용만 덮어쓴다.
cat "$tmp" >"$CADDYFILE"; rm -f "$tmp"
docker exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || restore
docker exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || restore
echo "caddy-apply: 적용 (백업 $backup)"
