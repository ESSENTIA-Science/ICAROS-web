#!/usr/bin/env bash
# ICAROS 컨테이너(icaros_net 10.251.0.0/24)에서 IMDS(169.254.169.254)로 가는 패킷을 막는다.
# 호스트 경로: /opt/icaros/imds-block.sh   사용: imds-block.sh apply|remove|status
#
# 왜: IMDS hop limit 이 2라 컨테이너도 인스턴스 역할(essentia-api-ec2, ESSENTIA S3·Parameter Store 권한)을 얻을 수 있다.
#     hop limit 을 바꾸면 essentia-api 가 멈출 수 있어 바꾸지 않고, ICAROS 대역만 DOCKER-USER 에서 DROP 한다.
#     ESSENTIA 컨테이너(다른 대역)는 영향이 없다.
# 멱등: 같은 규칙이 있으면 다시 넣지 않는다(iptables -C).
# 재부팅·docker 재시작 유지: icaros-imds-block.service(After/PartOf=docker.service)가 apply 를 다시 실행한다.
#   docker 는 DOCKER-USER 체인을 비우지 않지만, 재부팅하면 iptables 규칙이 모두 사라지므로 unit 이 필요하다.
set -euo pipefail

SUBNET="${ICAROS_SUBNET:-10.251.0.0/24}"
IMDS="169.254.169.254/32"
CHAIN="DOCKER-USER"
COMMENT="icaros-imds-block"
IPT="${IPTABLES_BIN:-iptables}"

rule=(-s "$SUBNET" -d "$IMDS" -m comment --comment "$COMMENT" -j DROP)

ensure_chain() {
  # docker 가 아직 체인을 만들지 않았으면 기다린다(docker.service 직후 경합).
  local _
  for _ in $(seq 1 30); do
    "$IPT" -w -n -L "$CHAIN" >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "imds-block: $CHAIN 체인이 없습니다(docker 가 iptables 를 관리하는지 확인)." >&2
  exit 1
}

case "${1:-}" in
  apply)
    ensure_chain
    if "$IPT" -w -C "$CHAIN" "${rule[@]}" 2>/dev/null; then
      echo "imds-block: 이미 적용됨"
    else
      # 맨 앞에 넣는다 — DOCKER-USER 끝의 RETURN 보다 먼저 맞아야 한다.
      "$IPT" -w -I "$CHAIN" 1 "${rule[@]}"
      echo "imds-block: 적용 ($SUBNET -> $IMDS DROP)"
    fi
    ;;
  remove)
    while "$IPT" -w -C "$CHAIN" "${rule[@]}" 2>/dev/null; do
      "$IPT" -w -D "$CHAIN" "${rule[@]}"
    done
    echo "imds-block: 제거"
    ;;
  status)
    if "$IPT" -w -C "$CHAIN" "${rule[@]}" 2>/dev/null; then
      echo "imds-block: 적용됨"
    else
      echo "imds-block: 없음"
      exit 1
    fi
    ;;
  *)
    echo "사용: $0 apply|remove|status" >&2
    exit 2
    ;;
esac
