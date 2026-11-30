#!/usr/bin/env bash
# STP 3 step 3: Gitea and Argo CD (with KSOPS) in the kind cluster for the 3.4 tests.
# The Gitea repository starts with charts/ and an empty projects/; tests add projects/test-*.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"
argocd_chart_version=$(sed -n 's/^ *targetRevision: \([0-9.]*\).*/\1/p' platform/argocd/argocd.yaml)
gitea_image="gitea/gitea:28.4.0-rootless"
state="${GITOPS_STATE:-$root/artifacts/gitops}"
mkdir -p "$state"

# Gitea with SQLite, one admin user and one repository.
kubectl create namespace gitea
kubectl -n gitea apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata: { name: gitea }
spec:
  replicas: 1
  selector: { matchLabels: { app: gitea } }
  template:
    metadata: { labels: { app: gitea } }
    spec:
      containers:
        - name: gitea
          image: $gitea_image
          env:
            - { name: GITEA__security__INSTALL_LOCK, value: "true" }
            - { name: GITEA__database__DB_TYPE, value: sqlite3 }
            - { name: GITEA__server__ROOT_URL, value: "http://gitea.gitea.svc:3000/" }
            - { name: GITEA__repository__DEFAULT_BRANCH, value: main }
          ports: [{ containerPort: 3000 }]
          readinessProbe: { httpGet: { path: /api/healthz, port: 3000 } }
---
apiVersion: v1
kind: Service
metadata: { name: gitea }
spec:
  selector: { app: gitea }
  ports: [{ port: 3000, targetPort: 3000 }]
EOF
kubectl -n gitea rollout status deploy/gitea --timeout=5m
password="test-$(openssl rand -hex 8)"
kubectl -n gitea exec deploy/gitea -- gitea admin user create --admin --username test-admin \
  --password "$password" --email test-admin@example.test --must-change-password=false >/dev/null
kubectl -n gitea port-forward svc/gitea 3000:3000 >"$state/port-forward.log" 2>&1 &
echo $! > "$state/port-forward.pid"
for _ in $(seq 1 30); do curl -fs http://localhost:3000/api/healthz >/dev/null && break; sleep 1; done
curl -fs -u "test-admin:$password" -H 'Content-Type: application/json' \
  -d '{"name":"seren-infra","default_branch":"main"}' http://localhost:3000/api/v1/user/repos >/dev/null
echo "http://test-admin:$password@localhost:3000/test-admin/seren-infra.git" > "$state/push-url"

work=$(mktemp -d)
mkdir -p "$work/projects"
cp -r charts "$work/"
touch "$work/projects/.keep"
git -C "$work" init -q -b main
git -C "$work" -c user.name=test -c user.email=test@example.test add -A
git -C "$work" -c user.name=test -c user.email=test@example.test commit -q -m "test: charts and an empty projects folder"
git -C "$work" push -q "$(cat "$state/push-url")" main

# An age key for this run only (STP 1.2). The public half is kept for the tests.
age-keygen -o "$state/age.txt" 2>/dev/null
age-keygen -y "$state/age.txt" > "$state/age.pub"
kubectl create namespace argocd
kubectl -n argocd create secret generic sops-age --from-file=keys.txt="$state/age.txt"
# Chart argo-cd 10.20.0 pulls ecr-public.aws.com/docker/library/redis:8.6.4-alpine.
# Anonymous pulls of that registry returned 429, so the pod stayed ImagePullBackOff and
# helm --wait failed on Deployment/argocd/argocd-redis (runs 46396692834, 46399933798).
# mirror.gcr.io serves the same digest. Pull one platform: kind's ctr import
# --all-platforms fails on the manifest list with "content digest ...: not found"
# (run 46403058136). Load it under the chart's name so kubelet uses IfNotPresent
# and does not pull from public ECR.
redis_image="ecr-public.aws.com/docker/library/redis:8.6.4-alpine"
mirror_image="mirror.gcr.io/library/redis:8.6.4-alpine"
pulled=0
for wait in 5 10 20 40; do
  if docker pull --platform linux/amd64 "$mirror_image"; then
    pulled=1
    break
  fi
  sleep "$wait"
done
[ "$pulled" -eq 1 ]
docker tag "$mirror_image" "$redis_image"
kind load docker-image "$redis_image" --name "${KIND_CLUSTER_NAME:-seren-kind}"
helm install argocd argo-cd --repo https://argoproj.github.io/argo-helm --version "$argocd_chart_version" \
  -n argocd -f bootstrap/argocd/values.yaml --wait --timeout 10m

# The operating projects and ApplicationSet, pointed at Gitea.
gitea_url="http://gitea.gitea.svc:3000/test-admin/seren-infra.git"
for file in platform/argocd/projects.yaml platform/argocd/applicationsets.yaml; do
  sed "s#https://github.com/seren-wib/seren-infra#$gitea_url#g" "$file" > "$state/$(basename "$file")"
done
kubectl apply -f "$state/projects.yaml"
kubectl apply -f platform/argocd/build-namespace-pods.yaml
kubectl apply -f platform/argocd/namespace-pod-security.yaml
# Only the project sets: platform/ is not in the Gitea repository.
kubectl apply -f <(awk 'BEGIN{RS="---\n"; ORS="---\n"} /name: (project-appprojects|projects)\n/' "$state/applicationsets.yaml")
echo "gitops ready"
