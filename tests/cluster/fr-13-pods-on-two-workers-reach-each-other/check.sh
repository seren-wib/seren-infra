#!/usr/bin/env bash
# FR-13: Pods on two different workers reach each other over the Pod network.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then kubectl -n "$ns" delete pod test-a test-b --ignore-not-found >/dev/null; exit 0; fi

restricted_pod "$ns" test-a "$agnhost" netexec --http-port=8080
kubectl -n "$ns" wait --for=condition=Ready pod/test-a --timeout=120s >/dev/null
node_a=$(kubectl -n "$ns" get pod test-a -o jsonpath='{.spec.nodeName}')
manifest="apiVersion: v1
kind: Pod
metadata: { name: test-b, namespace: $ns }
spec:
  securityContext: { runAsNonRoot: true, runAsUser: 65534, seccompProfile: { type: RuntimeDefault } }
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - { key: kubernetes.io/hostname, operator: NotIn, values: [$node_a] }
  containers:
    - name: main
      image: $agnhost
      args: [pause]
      securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }"
echo "$manifest" | kubectl apply -f - >/dev/null
kubectl -n "$ns" wait --for=condition=Ready pod/test-b --timeout=120s >/dev/null
node_b=$(kubectl -n "$ns" get pod test-b -o jsonpath='{.spec.nodeName}')
[ "$node_a" != "$node_b" ] || fail "both pods on $node_a"
ip_a=$(kubectl -n "$ns" get pod test-a -o jsonpath='{.status.podIP}')
kubectl -n "$ns" exec test-b -- /agnhost connect "$ip_a:8080" --timeout=5s || fail "no connection from $node_b to $node_a"
echo "pod on $node_b reached pod on $node_a"
