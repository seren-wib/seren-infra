#!/usr/bin/env bash
# FR-28: a commit that changes a ConfigMap reaches the cluster without a manual sync.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app28
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

config() {
  add_resource "$app" configmap.yaml "apiVersion: v1
kind: ConfigMap
metadata: { name: test-config }
data: { value: $1 }"
}
add() { project_folder "$app"; config before; }
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy"

commit "test: change $app" config after >/dev/null
for _ in $(seq 1 36); do
  refresh "$app"
  value=$(kubectl -n "$app" get configmap test-config -o jsonpath='{.data.value}')
  if [ "$value" = after ]; then echo "value changed to 'after' with no manual sync"; exit 0; fi
  sleep 5
done
fail "value is still '$value'"
