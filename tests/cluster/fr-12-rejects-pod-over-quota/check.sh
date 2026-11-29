#!/usr/bin/env bash
# FR-12: the API refuses a Pod whose requests go over the namespace quota.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr12
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns"
manifest="apiVersion: v1
kind: Pod
metadata: { name: test-big, namespace: $ns }
spec:
  securityContext: { runAsNonRoot: true, runAsUser: 65534, seccompProfile: { type: RuntimeDefault } }
  containers:
    - name: main
      image: $busybox
      args: [sleep, \"3600\"]
      resources: { requests: { cpu: \"3\", memory: 128Mi }, limits: { memory: 256Mi } }
      securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }"
out=$(echo "$manifest" | kubectl apply -f - 2>&1 || true)
echo "$out" | grep -q "exceeded quota" || fail "not refused by quota: $out"
echo "refused: exceeded quota"
