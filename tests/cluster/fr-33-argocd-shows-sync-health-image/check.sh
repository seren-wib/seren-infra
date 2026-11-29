#!/usr/bin/env bash
# FR-33: argocd app list shows sync and health per Application, and argocd app get shows the image.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app33
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

add() { project_folder "$app"; add_resource "$app" web.yaml "$(deployment_yaml web "$agnhost")"; }
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy" 240

# Core mode talks to the API server with the kubeconfig, like the operator's port-forward session.
export ARGOCD_OPTS="--core"
kubectl config set-context --current --namespace=argocd >/dev/null
row=$(argocd app list -o wide | awk -v a="argocd/$app" '$1 == a || $1 == "'"$app"'"')
echo "$row" | grep -q Synced || fail "no sync status in: $row"
echo "$row" | grep -q Healthy || fail "no health status in: $row"
argocd app get "$app" -o json | grep -q "\"$agnhost\"" || fail "image not in the app summary"
echo "app list: $row"
echo "app get summary has $agnhost"
