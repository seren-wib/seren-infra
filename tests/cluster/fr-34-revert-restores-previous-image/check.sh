#!/usr/bin/env bash
# FR-34: reverting the commit that changed an image tag brings the previous tag back.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app34
before="registry.k8s.io/e2e-test-images/agnhost:2.52"
after="$agnhost"
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

image() { add_resource "$app" web.yaml "$(deployment_yaml web "$1")"; }
add() { project_folder "$app"; image "$before"; }
deployed() { kubectl -n "$app" get deploy web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null; }
wait_image() {
  for _ in $(seq 1 36); do
    refresh "$app"
    [ "$(deployed)" = "$1" ] && return 0
    sleep 5
  done
  fail "image is '$(deployed)', wanted $1"
}

commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy" 240
change=$(commit "test: $app to a new tag" image "$after")
wait_image "$after"
revert "$change"
wait_image "$before"
echo "revert of $change brought back $before"
