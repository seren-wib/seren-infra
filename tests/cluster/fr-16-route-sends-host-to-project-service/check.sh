#!/usr/bin/env bash
# FR-16: a request through Gateway edge with the route's hostname reaches that project's Service.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr16
client_ns="$NAMESPACE"
if [ "${1:-}" = cleanup ]; then
  kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null
  exit 0
fi
host="test-$RANDOM$RANDOM.invalid"

kubectl create namespace gateway --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl apply -f "$root/platform/gateway/gateway.yaml" >/dev/null
project_namespace "$ns" --set "ingressFrom={gateway}"
server "$ns" test-server
kubectl apply -f - >/dev/null <<EOF
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: test-route
  namespace: $ns
spec:
  parentRefs:
    - name: edge
      namespace: gateway
  hostnames:
    - $host
  rules:
    - backendRefs:
        - name: test-server
          port: 80
EOF
restricted_pod "$client_ns" test-client "$agnhost" pause
kubectl -n "$client_ns" wait --for=condition=Ready pod/test-client --timeout=120s >/dev/null
# get <host>: "<status> <body>" of /hostname through the Gateway Service.
get() {
  kubectl -n "$client_ns" exec test-client -- curl -s -m 10 -w ' %{http_code}' -H "Host: $1" \
    http://cilium-gateway-edge.gateway.svc.cluster.local/hostname | awk '{ code = $NF; $NF = ""; print code, $0 }' || true
}

answer=""
for i in $(seq 1 30); do
  answer="$(get "$host")"
  case "$answer" in "200 test-server"*) break ;; esac
  sleep 5
done
case "$answer" in "200 test-server"*) echo "route host answered by the project Service (try $i)" ;; *) fail "route host got: $answer" ;; esac
other="$(get "other-$host")"
case "$other" in 404*) echo "unknown host got 404" ;; *) fail "unknown host got: $other" ;; esac
