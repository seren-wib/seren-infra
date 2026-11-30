#!/usr/bin/env bash
# FR-2, DR-5: the control plane keeps its taint and gets none of 3 untolerated replicas.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then kubectl -n "$ns" delete deploy test-fr2 --ignore-not-found >/dev/null; exit 0; fi

taints=$(kubectl get nodes -l node-role.kubernetes.io/control-plane -o jsonpath='{range .items[*]}{range .spec.taints[*]}{.key}:{.effect}{"\n"}{end}{end}')
echo "$taints" | grep -qx 'node-role.kubernetes.io/control-plane:NoSchedule' || fail "control plane taint missing: $taints"

kubectl apply -f - >/dev/null <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: test-fr2
  namespace: $ns
spec:
  replicas: 3
  selector:
    matchLabels: { app: test-fr2 }
  template:
    metadata:
      labels: { app: test-fr2 }
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: pause
          image: registry.k8s.io/pause:3.10
          securityContext:
            allowPrivilegeEscalation: false
            capabilities: { drop: [ALL] }
EOF
kubectl -n "$ns" rollout status deploy/test-fr2 --timeout=120s >/dev/null
control_planes=$(kubectl get nodes -l node-role.kubernetes.io/control-plane -o jsonpath='{.items[*].metadata.name}')
placed=$(kubectl -n "$ns" get pods -l app=test-fr2 -o jsonpath='{.items[*].spec.nodeName}')
[ "$(echo "$placed" | wc -w)" -eq 3 ] || fail "expected 3 pods, got: $placed"
for node in $placed; do
  for cp in $control_planes; do [ "$node" != "$cp" ] || fail "pod on control plane $cp"; done
done
echo "3 pods on $placed, none on $control_planes"
