#!/usr/bin/env bash
# GitHub Actions → SSM ICAROS-Deploy(deploy.sh --<component> <sha>) 실행 후 결과 대기.
# 사용: ci-deploy.sh web|api <40자 sha>   (ICAROS-api 저장소 워크플로도 같은 내용을 쓴다)
set -euo pipefail
COMPONENT="$1"; SHA="$2"; NAME="${INSTANCE_NAME_TAG:-essentia-backend}"
IDS=$(aws ec2 describe-instances --filters "Name=tag:Name,Values=$NAME" "Name=instance-state-name,Values=running" \
  --query 'Reservations[].Instances[].InstanceId' --output text)
set -- $IDS
[ "$#" -eq 1 ] || { echo "::error::Name=$NAME running 인스턴스가 1대가 아니다: '$IDS'"; exit 1; }
INSTANCE_ID="$1"
CMD_ID=$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name ICAROS-Deploy \
  --comment "icaros $COMPONENT ${SHA::7}" --timeout-seconds 600 \
  --parameters "Component=$COMPONENT,Sha=$SHA" --query Command.CommandId --output text)
echo "CommandId=$CMD_ID"
show() { aws ssm get-command-invocation --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" \
  --query '[StandardOutputContent,StandardErrorContent]' --output text | grep -vE 'Extracting|Downloading|Waiting|Verifying|Pull complete|Already exists' || true; }
for _ in $(seq 1 240); do
  S=$(aws ssm get-command-invocation --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" --query Status --output text 2>/dev/null || echo Pending)
  case "$S" in
    Success) show; exit 0 ;;
    Failed|Cancelled|TimedOut) echo "::error::SSM 배포 실패 ($S) — deploy.sh 롤백 여부는 아래 출력 확인"; show; exit 1 ;;
  esac
  sleep 5
done
echo "::error::SSM 결과 대기 시간 초과"; show; exit 1
