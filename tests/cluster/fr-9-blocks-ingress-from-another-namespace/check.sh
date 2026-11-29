#!/usr/bin/env bash
# FR-9: a project namespace takes no connection from another namespace until a policy allows it.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr9
client_ns="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns"
server "$ns" test-server
restricted_pod "$client_ns" test-client "$agnhost" pause
kubectl -n "$client_ns" wait --for=condition=Ready pod/test-client --timeout=120s >/dev/null
target="test-server.$ns.svc.cluster.local:80"

if kubectl -n "$client_ns" exec test-client -- /agnhost connect "$target" --timeout=5s; then
  fail "connected before any allow policy"
fi
echo "blocked without a policy"
project_namespace "$ns" --set "ingressFrom={$client_ns}"
for i in 1 2 3 4 5 6; do
  if kubectl -n "$client_ns" exec test-client -- /agnhost connect "$target" --timeout=5s; then
    echo "connected after allow-from-$client_ns (try $i)"
    exit 0
  fi
  sleep 5
done
fail "still blocked after the allow policy"
