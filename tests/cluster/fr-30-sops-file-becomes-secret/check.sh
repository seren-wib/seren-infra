#!/usr/bin/env bash
# FR-30: a SOPS file encrypted with this run's public key becomes a Secret with the original value.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
. "$root/tests/cluster/lib/gitops.sh"
app=test-app30
if [ "${1:-}" = cleanup ]; then commit "test: remove $app" rm -rf "projects/$app" >/dev/null || true; exit 0; fi

value="plain-$(openssl rand -hex 6)"
add() {
  project_folder "$app"
  local dir="projects/$app/manifests"
  printf 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: test-secret\nstringData:\n  value: %s\n' "$value" > "$dir/test.sops.yaml"
  sops --encrypt --age "$(cat "$state/age.pub")" --encrypted-regex '^(data|stringData)$' --in-place "$dir/test.sops.yaml"
  grep -q "$value" "$dir/test.sops.yaml" && fail "plaintext left in the SOPS file"
  printf 'apiVersion: viaduct.ai/v1\nkind: ksops\nmetadata:\n  name: secrets\n  annotations:\n    config.kubernetes.io/function: |\n      exec:\n        path: ksops\nfiles:\n  - test.sops.yaml\n' > "$dir/ksops.yaml"
  printf 'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\ngenerators:\n  - ksops.yaml\n' > "$dir/kustomization.yaml"
}
commit "test: add $app" add >/dev/null
wait_app "$app" "Synced Healthy"
got=$(kubectl -n "$app" get secret test-secret -o jsonpath='{.data.value}' | base64 -d)
[ "$got" = "$value" ] || fail "secret value differs"
echo "Secret test-secret holds the original value"
