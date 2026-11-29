#!/usr/bin/env bash
# FR-11: a container without resources gets the limit range defaults and no CPU limit.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr11
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns"
restricted_pod "$ns" test-defaults "$busybox" sleep 3600
got=$(kubectl -n "$ns" get pod test-defaults -o jsonpath='{.spec.containers[0].resources.requests.cpu} {.spec.containers[0].resources.requests.memory} {.spec.containers[0].resources.limits.memory} [{.spec.containers[0].resources.limits.cpu}]')
[ "$got" = "100m 128Mi 256Mi []" ] || fail "resources: $got"
echo "resources: $got"
