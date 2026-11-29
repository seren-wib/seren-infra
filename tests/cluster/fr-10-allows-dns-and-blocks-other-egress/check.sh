#!/usr/bin/env bash
# FR-10: a project Pod resolves names through kube-dns and reaches nothing else.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr10
other="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns"
server "$other" test-server
restricted_pod "$ns" test-client "$busybox" sleep 3600
kubectl -n "$ns" wait --for=condition=Ready pod/test-client --timeout=120s >/dev/null

kubectl -n "$ns" exec test-client -- nslookup kubernetes.default.svc.cluster.local >/dev/null || fail "dns lookup failed"
echo "dns lookup works"
if kubectl -n "$ns" exec test-client -- wget -T 5 -qO /dev/null "http://test-server.$other.svc.cluster.local"; then
  fail "egress to another namespace was allowed"
fi
echo "egress to another namespace blocked"
