#!/usr/bin/env bash
# FR-29, DR-1: a direct kubectl edit shows as OutOfSync and is not overwritten (selfHeal off).
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app29
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

add() {
  project_folder "$app"
  add_resource "$app" configmap.yaml "apiVersion: v1
kind: ConfigMap
metadata: { name: test-config }
data: { value: from-git }"
}
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy"

kubectl -n "$app" patch configmap test-config --type merge -p '{"data":{"value":"edited"}}' >/dev/null
wait_app "$app" "OutOfSync Healthy" 90
sleep 30
refresh "$app"
value=$(kubectl -n "$app" get configmap test-config -o jsonpath='{.data.value}')
[ "$value" = edited ] || fail "Argo CD overwrote the edit: '$value'"
echo "OutOfSync, value stays 'edited' 30 s later"
