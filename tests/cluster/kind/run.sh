#!/usr/bin/env bash
# npm run test:cluster:kind (STP 3): builds a kind cluster like the operating one, runs the
# Chainsaw tests labelled kind=true, and deletes the cluster. Needs docker, kind, kubectl, helm, chainsaw.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"

name=seren-kind
node_image="kindest/node:v1.36.4@sha256:099e049362a1526b2db71494e1947aae99bd16290d7c895f2b7ea312e3cbfaed"
cilium_version=1.20.5    # same as the operating cluster (SIP 1.2)
gateway_api_version=v1.6.3
artifacts="${ARTIFACTS:-$root/artifacts/cluster}"
mkdir -p "$artifacts"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    kubectl get events -A --sort-by=.lastTimestamp > "$artifacts/events.txt" 2>&1 || true
    kubectl get pods -A -o wide > "$artifacts/pods.txt" 2>&1 || true
  fi
  if [ -z "${KEEP_CLUSTER:-}" ]; then kind delete cluster --name "$name" || true; fi
  exit "$status"
}
trap cleanup EXIT

started=$(date +%s)
kind create cluster --name "$name" --image "$node_image" --config tests/cluster/kind/cluster.yaml
kubectl config use-context "kind-$name"

kubectl apply --server-side -f "https://github.com/kubernetes-sigs/gateway-api/releases/download/$gateway_api_version/standard-install.yaml"
helm install cilium cilium --repo https://helm.cilium.io --version "$cilium_version" -n kube-system \
  -f bootstrap/cilium/values.yaml -f tests/cluster/kind/cilium-values.yaml --wait --timeout 10m
kubectl wait --for=condition=Ready nodes --all --timeout=5m
kubectl -n kube-system rollout status deploy/coredns --timeout=5m
echo "cluster ready in $(( $(date +%s) - started ))s"
GITOPS_STATE="$artifacts/../gitops" bash tests/cluster/kind/gitops.sh
export GITOPS_STATE="$artifacts/../gitops"
echo "gitops ready in $(( $(date +%s) - started ))s"

chainsaw test tests/cluster --config tests/cluster/.chainsaw.yaml --selector kind=true \
  --report-format JUNIT-TEST --report-path "$artifacts" --report-name chainsaw
echo "done in $(( $(date +%s) - started ))s"
