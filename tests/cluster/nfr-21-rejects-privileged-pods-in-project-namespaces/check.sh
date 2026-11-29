#!/usr/bin/env bash
# NFR-21: Pod Security restricted refuses a privileged Pod in a project namespace.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-nfr21
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns"
manifest="apiVersion: v1
kind: Pod
metadata: { name: test-privileged, namespace: $ns }
spec:
  containers:
    - name: main
      image: $busybox
      args: [sleep, \"3600\"]
      securityContext: { privileged: true }"
out=$(echo "$manifest" | kubectl apply -f - 2>&1 || true)
echo "$out" | grep -q 'violates PodSecurity "restricted' || fail "not refused by Pod Security: $out"
echo "refused by Pod Security restricted"
