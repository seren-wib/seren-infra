# Shared helpers for tests/cluster/*/check.sh. Source it; do not run it.
# Test resources are named test-* and removed by each test's cleanup (STP 1.2).

root="$(git rev-parse --show-toplevel)"
agnhost="registry.k8s.io/e2e-test-images/agnhost:2.53"
busybox="busybox:1.37.0"

# project_namespace <namespace> [helm args...]: the namespace template, applied like Argo CD does.
project_namespace() {
  local ns="$1"; shift
  local manifest
  manifest=$(helm template "$ns" "$root/charts/project" --set namespace="$ns" "$@")
  # The ServiceAccount controller may create "default" between the Namespace and our apply.
  for _ in 1 2 3; do echo "$manifest" | kubectl apply -f - >/dev/null 2>&1 && break; sleep 2; done
  echo "$manifest" | kubectl apply -f - >/dev/null
  kubectl wait --for=jsonpath='{.status.phase}'=Active "namespace/$ns" --timeout=60s >/dev/null
}

# restricted_pod <namespace> <name> <image> [args...]: a Pod that passes Pod Security restricted.
restricted_pod() {
  local ns="$1" name="$2" image="$3"; shift 3
  local args=""
  for a in "$@"; do args="$args\"$a\", "; done
  kubectl apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: $name
  namespace: $ns
  labels: { app: $name }
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 65534
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: main
      image: $image
      args: [${args%, }]
      securityContext:
        allowPrivilegeEscalation: false
        capabilities: { drop: [ALL] }
EOF
}

# server <namespace> <name>: agnhost netexec on 8080 behind a Service on port 80.
server() {
  local ns="$1" name="$2"
  restricted_pod "$ns" "$name" "$agnhost" netexec --http-port=8080
  kubectl -n "$ns" expose pod "$name" --port=80 --target-port=8080 >/dev/null
  kubectl -n "$ns" wait --for=condition=Ready "pod/$name" --timeout=120s >/dev/null
}

fail() { echo "FAIL: $*" >&2; exit 1; }
