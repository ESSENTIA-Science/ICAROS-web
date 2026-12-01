#!/usr/bin/env bash
# ICAROS 배포. 호스트 경로: /opt/icaros/deploy.sh
#   사용: deploy.sh [--web <40자 sha>] [--api <40자 sha>]   (생략한 쪽은 release.env 의 현재 태그 유지)
#
#   1. flock 으로 동시 실행 방지
#   2. SSM /icaros/ec2/env (SecureString, icaros-runtime 역할) → /etc/icaros/icaros.env (root 0600)
#      SSM /icaros/api/db-ca-bundle → /etc/icaros/db-ca.pem
#   3. 인스턴스 역할로 ECR 로그인(ICAROS 전용 DOCKER_CONFIG) → pull
#   4. up -d → web·api healthy + 127.0.0.1:3200·3201 응답을 HEALTH_TIMEOUT 초 대기
#   5. 실패: 직전 태그로 롤백(없으면 ICAROS 컨테이너를 멈춰 ESSENTIA 메모리를 지킨다)
#   6. 성공: release.env 원자적 갱신, 현재·직전 외 ICAROS 이미지 정리
set -euo pipefail

DIR="${ICAROS_DIR:-/opt/icaros}"
ENV_FILE="${ICAROS_ENV_FILE:-/etc/icaros/icaros.env}"
CA_FILE="${ICAROS_CA_FILE:-/etc/icaros/db-ca.pem}"
LOCK="${ICAROS_LOCK_FILE:-/run/lock/icaros-deploy.lock}"
PROJECT=icaros-prod
REGION=ap-northeast-2
export ICAROS_REGISTRY="${ICAROS_REGISTRY:-009144422504.dkr.ecr.ap-northeast-2.amazonaws.com}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
RELEASE="$DIR/release.env"
export DOCKER_CONFIG="$DIR/.docker"

log() { printf '[icaros-deploy %s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
die() { log "오류: $*"; exit 1; }
is_sha() { [[ "${1:-}" =~ ^[0-9a-f]{40}$ ]]; }
release_get() { [[ -f "$RELEASE" ]] && sed -n "s/^$1=\([0-9a-f]\{40\}\)\$/\1/p" "$RELEASE" | tail -n1 || true; }
compose() { docker compose -p "$PROJECT" -f "$DIR/compose.yml" --env-file "$ENV_FILE" "$@"; }

# icaros-runtime 단기 자격 증명으로만 비밀값을 읽는다(인스턴스 역할에는 /icaros 권한이 없다).
runtime_aws() { AWS_CONFIG_FILE="$DIR/aws-config.host" AWS_PROFILE=icaros-runtime AWS_SHARED_CREDENTIALS_FILE=/dev/null aws --region "$REGION" "$@"; }

sync_secrets() {
  install -d -m 0700 "$(dirname "$ENV_FILE")"
  local tmp; tmp="$(mktemp "$(dirname "$ENV_FILE")/.env.XXXXXX")"
  runtime_aws ssm get-parameter --with-decryption --name /icaros/ec2/env --query Parameter.Value --output text >"$tmp"
  grep -q '^DATABASE_URL=' "$tmp" || { rm -f "$tmp"; die "SSM /icaros/ec2/env 형식 오류"; }
  chmod 0600 "$tmp"; mv -f "$tmp" "$ENV_FILE"
  tmp="$(mktemp "$(dirname "$CA_FILE")/.ca.XXXXXX")"
  runtime_aws ssm get-parameter --name /icaros/api/db-ca-bundle --query Parameter.Value --output text >"$tmp"
  grep -q 'BEGIN CERTIFICATE' "$tmp" || { rm -f "$tmp"; die "DB CA 형식 오류"; }
  chmod 0644 "$tmp"; mv -f "$tmp" "$CA_FILE"
}

healthy() {
  local svc cid
  for svc in web api; do
    cid="$(compose ps -q "$svc" 2>/dev/null || true)"; [[ -n "$cid" ]] || return 1
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null)" == healthy ]] || return 1
  done
  curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:3200/public-version/ &&
    curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:3201/healthz
}

up() {
  export WEB_TAG="$1" API_TAG="$2"
  compose up -d --remove-orphans web api || return 1
  local deadline=$((SECONDS + HEALTH_TIMEOUT))
  until healthy; do ((SECONDS < deadline)) || return 1; sleep 3; done
}

write_release() {
  local tmp; tmp="$(mktemp "$DIR/.release.XXXXXX")"
  printf 'WEB_TAG=%s\nAPI_TAG=%s\nPREV_WEB_TAG=%s\nPREV_API_TAG=%s\nDEPLOYED_AT=%s\n' \
    "$1" "$2" "$3" "$4" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$tmp"
  chmod 0644 "$tmp"; mv -f "$tmp" "$RELEASE"
}

prune() {
  docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | grep -E "^${ICAROS_REGISTRY//./\\.}/icaros-(web|api):[0-9a-f]{40}\$" \
    | while read -r ref; do
        case "${ref##*:}" in "$1"|"$2"|"$3"|"$4") ;; *) docker image rm "$ref" >/dev/null 2>&1 || true ;; esac
      done || true
}

main() {
  local cur_web cur_api web api
  cur_web="$(release_get WEB_TAG)"; cur_api="$(release_get API_TAG)"
  web="$cur_web"; api="$cur_api"
  while (($#)); do
    case "$1" in
      --web) web="${2:-}"; shift 2 ;;
      --api) api="${2:-}"; shift 2 ;;
      *) die "사용: deploy.sh [--web <sha>] [--api <sha>]" ;;
    esac
  done
  is_sha "$web" && is_sha "$api" || die "web·api 태그가 모두 필요합니다(첫 배포는 둘 다 지정)."
  "$DIR/bin/icaros-creds" >/dev/null || die "단기 자격 증명이 없습니다(systemctl status icaros-creds.timer)."

  mkdir -p "$(dirname "$LOCK")"; exec 9>"$LOCK"; flock -w 600 9 || die "다른 배포가 10분 넘게 진행 중입니다."
  log "배포 web=$web api=$api (현재 web=${cur_web:-없음} api=${cur_api:-없음})"

  sync_secrets || die "비밀값 동기화 실패"
  "$DIR/caddy-snippet.sh" >/dev/null || die "caddy 스니펫 갱신 실패"
  install -d -m 0700 "$DOCKER_CONFIG"
  aws ecr get-login-password --region "$REGION" | docker login -u AWS --password-stdin "$ICAROS_REGISTRY" >/dev/null || die "ECR 로그인 실패"
  WEB_TAG="$web" API_TAG="$api" compose pull web api || die "pull 실패"

  if up "$web" "$api"; then
    write_release "$web" "$api" "$cur_web" "$cur_api"
    prune "$web" "$api" "$cur_web" "$cur_api"
    log "배포 성공"; return 0
  fi
  log "헬스 실패(${HEALTH_TIMEOUT}s)"; compose ps >&2 || true; compose logs --no-color --tail 60 web api >&2 || true
  if is_sha "$cur_web" && is_sha "$cur_api" && up "$cur_web" "$cur_api"; then
    log "직전 태그로 롤백 완료"
  else
    log "롤백 불가 — ICAROS 컨테이너를 멈춥니다."; compose stop web api || true
  fi
  exit 1
}

[[ "${BASH_SOURCE[0]}" == "$0" ]] && main "$@"
