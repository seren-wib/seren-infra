#!/usr/bin/env bash
# FR-8: the namespace template makes one quota, one limit range, the default policies and the allow policies.
set -euo pipefail
. "$(git rev-parse --show-toplevel)/tests/cluster/lib/common.sh"
ns=test-fr8
if [ "${1:-}" = cleanup ]; then kubectl delete ns "$ns" --ignore-not-found --wait=false >/dev/null; exit 0; fi

project_namespace "$ns" --set 'ingressFrom={gateway,monitoring}'
[ "$(kubectl -n "$ns" get resourcequota -o name | wc -l)" -eq 1 ] || fail "resource quota count"
[ "$(kubectl -n "$ns" get limitrange -o name | wc -l)" -eq 1 ] || fail "limit range count"
policies=$(kubectl -n "$ns" get networkpolicy -o jsonpath='{.items[*].metadata.name}' | tr ' ' '\n' | sort | tr '\n' ' ')
[ "$policies" = "allow-dns allow-from-monitoring default-deny " ] || fail "network policies: $policies"
kubectl -n "$ns" get ciliumnetworkpolicy allow-from-gateway >/dev/null || fail "gateway policy missing"
echo "quota 1, limit range 1, policies: ${policies}and allow-from-gateway"
