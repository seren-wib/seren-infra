#!/usr/bin/env bash
# DR-6, NFR-21, NFR-26:
# 1. Each project gets its own AppProject (project-<name>) scoped to <name> and <name>-build,
#    so a project Application cannot create resources in another project's namespace or -build namespace.
# 2. ValidatingAdmissionPolicy namespace-pod-security refuses non-platform Namespaces that do not
#    enforce restricted (unless <project>-build with seren-infra/build=true) and blocks weakening labels.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app_a=test-iso-a
app_b=test-iso-b
if [ "${1:-}" = cleanup ]; then
  commit "test: remove $app_a and $app_b" rm -rf "projects/$app_a" "projects/$app_b" >/dev/null || true
  exit 0
fi

# 1. Create project B with a build namespace, and project A trying to write into B's build namespace.
add_b() { project_folder "$app_b" "build:" "  enabled: true"; }
commit "test: add $app_b with build namespace" add_b >/dev/null
wait_app "$app_b" "Synced Healthy"
kubectl get namespace "$app_b-build" >/dev/null || fail "$app_b-build missing"

add_a_attack() {
  project_folder "$app_a"
  add_resource "$app_a" cross-ns.yaml "apiVersion: v1
kind: ConfigMap
metadata:
  name: stolen
  namespace: $app_b-build
data:
  from: $app_a"
}
commit "test: add $app_a targeting $app_b-build" add_a_attack >/dev/null

blocked=0
cond=""
for _ in $(seq 1 36); do
  refresh "$app_a"
  cond=$(kubectl -n argocd get application "$app_a" -o jsonpath='{.status.conditions[*].message} {.status.operationState.message}' 2>/dev/null || true)
  if echo "$cond" | grep -Eq "not permitted in project '?project-$app_a'?"; then
    blocked=1
    break
  fi
  sleep 5
done
[ "$blocked" -eq 1 ] || fail "$app_a cross-namespace write was not rejected by project-$app_a: $cond"
if kubectl -n "$app_b-build" get configmap stolen >/dev/null 2>&1; then
  fail "ConfigMap stolen was created in $app_b-build"
fi
echo "project-$app_a blocked cross-namespace write into $app_b-build"

# 2. namespace-pod-security rejects a privileged non-build namespace and rejects weakening labels.
out=$(kubectl apply -f - 2>&1 <<EOF || true
apiVersion: v1
kind: Namespace
metadata:
  name: test-evil-priv
  labels:
    pod-security.kubernetes.io/enforce: privileged
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/audit: restricted
EOF
)
echo "$out" | grep -q "namespace-pod-security" || fail "privileged namespace not refused: $out"

out=$(kubectl label namespace "$app_b" pod-security.kubernetes.io/enforce=privileged --overwrite 2>&1 || true)
echo "$out" | grep -q "namespace-pod-security" || fail "weakening project namespace enforce label not refused: $out"

out=$(kubectl label namespace "$app_b-build" seren-infra/build- 2>&1 || true)
echo "$out" | grep -q "namespace-pod-security" || fail "removing build label from build namespace not refused: $out"
echo "namespace-pod-security refused privileged creation and label weakening"
