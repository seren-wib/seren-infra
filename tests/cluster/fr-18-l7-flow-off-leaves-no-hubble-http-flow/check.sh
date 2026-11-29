#!/usr/bin/env bash
# FR-18: Hubble keeps HTTP (L7) flows only for a project that turns route.l7Flow on.
# The L7 policy matches the Pod port, so route.port here is both the Service port and the Pod port.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
off=test-fr18-off
on=test-fr18-on
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$off" "$on" --ignore-not-found --wait=false >/dev/null; exit 0; fi

kubectl create namespace gateway --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl apply -f "$root/platform/gateway/gateway.yaml" >/dev/null
client_ns="$NAMESPACE"
restricted_pod "$client_ns" test-client "$agnhost" pause
kubectl -n "$client_ns" wait --for=condition=Ready pod/test-client --timeout=120s >/dev/null

for ns in "$off" "$on"; do
  flag=false; [ "$ns" = "$on" ] && flag=true
  project_namespace "$ns" --set "ingressFrom={gateway}" --set route.service=test-server --set route.port=8080 \
    --set route.hostnamesFile=route-hostnames.sops.yaml --set route.l7Flow="$flag" --set uptimeCheck.path=/
  restricted_pod "$ns" test-server "$agnhost" netexec --http-port=8080
  kubectl -n "$ns" expose pod test-server --port=8080 --target-port=8080 >/dev/null
  kubectl -n "$ns" wait --for=condition=Ready pod/test-server --timeout=120s >/dev/null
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
    - $ns.invalid
  rules:
    - backendRefs:
        - name: test-server
          port: 8080
EOF
done

get() {
  kubectl -n "$client_ns" exec test-client -- curl -s -o /dev/null -m 10 -w '%{http_code}' -H "Host: $1.invalid" \
    http://cilium-gateway-edge.gateway.svc.cluster.local/hostname || true
}
for ns in "$off" "$on"; do
  for i in $(seq 1 30); do [ "$(get "$ns")" = 200 ] && break; sleep 5; done
  for i in $(seq 1 10); do [ "$(get "$ns")" = 200 ] || fail "$ns request $i did not get 200"; done
done
sleep 5
# flows <namespace>: HTTP flows that any Cilium agent saw for that namespace.
flows() {
  local pod total=0 n
  for pod in $(kubectl -n kube-system get pods -l k8s-app=cilium -o name); do
    n="$(kubectl -n kube-system exec "$pod" -c cilium-agent -- hubble observe --namespace "$1" --protocol http --last 500 -o compact | grep -c HTTP || true)"
    total=$((total + n))
  done
  echo "$total"
}
off_count="$(flows "$off")"
on_count="$(flows "$on")"
echo "HTTP flows: l7Flow off $off_count, on $on_count"
[ "$off_count" -eq 0 ] || fail "l7Flow off left $off_count HTTP flows"
[ "$on_count" -ge 10 ] || fail "l7Flow on shows only $on_count HTTP flows"
