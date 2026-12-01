#!/usr/bin/env bash
# 호스트 설치(root, 멱등). 이 디렉터리(infra/ec2/host)를 호스트에 복사한 뒤 실행한다.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
install -d -m 0755 /opt/icaros /opt/icaros/bin
install -d -m 0700 /etc/icaros
install -m 0644 "$SRC/compose.yml" "$SRC/aws-config" "$SRC/aws-config.host" /opt/icaros/
install -m 0755 "$SRC/deploy.sh" "$SRC/imds-block.sh" "$SRC/caddy-snippet.sh" "$SRC/caddy-apply.sh" /opt/icaros/
install -d -m 0755 /opt/icaros/caddy
install -m 0644 "$SRC/caddy/icaros.caddy" /opt/icaros/caddy/
install -m 0755 "$SRC/bin/icaros-creds" "$SRC/bin/icaros-creds-refresh" /opt/icaros/bin/
install -m 0644 "$SRC"/systemd/icaros-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now icaros-creds.timer
systemctl start icaros-creds.service
systemctl enable --now icaros-imds-block.service
/opt/icaros/imds-block.sh status
/opt/icaros/bin/icaros-creds >/dev/null && echo "install: 자격 증명 OK"
