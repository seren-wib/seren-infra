#!/usr/bin/env bash
# FR-27: a projects/<name>/ folder becomes an Application; removing it removes the Application and its namespace.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app27
if [ "${1:-}" = cleanup ]; then exit 0; fi

add() {
  project_folder "$app"
  add_resource "$app" configmap.yaml "apiVersion: v1
kind: ConfigMap
metadata: { name: test-config }
data: { value: one }"
}
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy"
kubectl -n "$app" get configmap test-config >/dev/null || fail "configmap missing"
echo "Application $app Synced Healthy, namespace and configmap present"

remove() { rm -rf "projects/$app"; }
commit "test: remove $app" remove >/dev/null
for _ in $(seq 1 36); do
  refresh
  if [ "$(app_status "$app")" = missing ] && ! kubectl get namespace "$app" >/dev/null 2>&1; then
    echo "Application and namespace gone after the folder was removed"
    exit 0
  fi
  sleep 5
done
fail "after removal: app '$(app_status "$app")', namespace $(kubectl get namespace "$app" -o jsonpath='{.status.phase}' 2>&1)"
