#!/usr/bin/env bash
# FR-32: an image that never gets Ready does not replace the running Pod, which keeps answering.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app32
client_ns="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

image() { add_resource "$app" web.yaml "$(deployment_yaml web "$1" "${2:-[netexec, --http-port=8080]}")"; }
add() { project_folder "$app" "ingressFrom: [$client_ns]"; image "$agnhost"; }
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy" 240
restricted_pod "$client_ns" test-client "$agnhost" pause
kubectl -n "$client_ns" wait --for=condition=Ready pod/test-client --timeout=120s >/dev/null
old_pod=$(kubectl -n "$app" get pods -l app=web -o jsonpath='{.items[0].metadata.name}')

commit "test: $app to an image that never gets ready" image registry.k8s.io/pause:3.10 "[]" >/dev/null
for _ in $(seq 1 24); do
  refresh "$app"
  [ "$(kubectl -n "$app" get deploy web -o jsonpath='{.spec.template.spec.containers[0].image}')" = registry.k8s.io/pause:3.10 ] && break
  sleep 5
done
sleep 30
kubectl -n "$app" rollout status deploy/web --timeout=5s >/dev/null 2>&1 && fail "rollout finished with a never-ready image"
[ "$(kubectl -n "$app" get pod "$old_pod" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}')" = True ] || fail "old pod not Ready"
kubectl -n "$client_ns" exec test-client -- /agnhost connect "web.$app.svc.cluster.local:80" --timeout=5s || fail "service stopped answering"
echo "rollout stuck, old pod $old_pod Ready and the Service answers"

commit "test: $app back to the working image" image "$agnhost" >/dev/null
for _ in $(seq 1 36); do
  refresh "$app"
  if kubectl -n "$app" rollout status deploy/web --timeout=5s >/dev/null 2>&1; then
    images=$(kubectl -n "$app" get pods -l app=web -o jsonpath='{range .items[*]}{.spec.containers[0].image}{"\n"}{end}' | sort -u)
    [ "$(echo "$images" | wc -l)" -eq 1 ] && [ "$images" = "$agnhost" ] && { echo "rollout done, one image: $images"; exit 0; }
  fi
  sleep 5
done
fail "rollout did not finish on the working image"
