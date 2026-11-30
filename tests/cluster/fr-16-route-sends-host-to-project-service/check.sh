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

# NFR-19: once the last backend is gone the Gateway must say so at once. With split xDS, Cilium keeps the
# old endpoint in Envoy and the request waits out the 5 s connect timeout (cilium/cilium#48460).
kubectl -n "$ns" delete pod test-server --wait=true >/dev/null
gone() {
  kubectl -n "$client_ns" exec test-client -- curl -s -m 10 -w '|%{http_code}|%{time_total}' -H "Host: $host" \
    http://cilium-gateway-edge.gateway.svc.cluster.local/hostname || true
}
sleep 15
for i in 1 2 3 4 5; do
  reply="$(gone)"
  IFS='|' read -r body code seconds <<< "$reply"
  echo "no backend, request $i: $code in ${seconds}s: $body"
  [ "$code" = 503 ] || fail "no backend: want 503, got $code"
  case "$body" in "no healthy upstream"*) ;; *) fail "no backend: want 'no healthy upstream', got: $body" ;; esac
  awk -v t="$seconds" 'BEGIN { exit !(t < 3) }' || fail "no backend: took ${seconds}s"
done
