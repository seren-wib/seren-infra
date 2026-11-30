# Helpers for the STP 3.4 tests: commit to the Gitea repository made by kind/gitops.sh and
# wait on Argo CD. Source after common.sh.

state="${GITOPS_STATE:-$root/artifacts/gitops}"
# Rebases after a concurrent push make commits too, so the identity is set for every git call.
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.test GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.test
push_url="$(cat "$state/push-url")"

# commit <message> <function> [args...]: clones the repository, runs the function inside it,
# commits everything and pushes. Retries on a concurrent push from another test.
commit() {
  local message="$1"; shift
  local dir
  dir=$(mktemp -d)
  git clone -q "$push_url" "$dir"
  (cd "$dir" && "$@")
  git -C "$dir" add -A
  git -C "$dir" -c user.name=test -c user.email=test@example.test commit -q -m "$message"
  for _ in 1 2 3 4 5; do
    git -C "$dir" push -q origin main 2>/dev/null && { git -C "$dir" rev-parse HEAD; rm -rf "$dir"; return 0; }
    git -C "$dir" pull -q --rebase origin main
  done
  fail "push failed: $message"
}

# revert <commit>: reverts one commit on main.
revert() {
  local sha="$1" dir
  dir=$(mktemp -d)
  git clone -q "$push_url" "$dir"
  git -C "$dir" -c user.name=test -c user.email=test@example.test revert --no-edit "$sha" >/dev/null
  for _ in 1 2 3 4 5; do
    git -C "$dir" push -q origin main 2>/dev/null && { rm -rf "$dir"; return 0; }
    git -C "$dir" pull -q --rebase origin main
  done
  fail "revert push failed: $sha"
}

# Ask Argo CD to read the repository now instead of on its 3 minute poll (STP 3.4).
refresh() {
  for set in project-appprojects projects; do
    kubectl -n argocd annotate applicationset "$set" argocd.argoproj.io/application-set-refresh=true --overwrite >/dev/null
  done
  if [ -n "${1:-}" ]; then
    for app in "appproject-$1" "$1"; do
      if kubectl -n argocd get application "$app" >/dev/null 2>&1; then
        kubectl -n argocd annotate application "$app" argocd.argoproj.io/refresh=hard --overwrite >/dev/null
      fi
    done
  fi
}

# app_status <name>: "<sync> <health>", or "missing".
app_status() {
  kubectl -n argocd get application "$1" -o jsonpath='{.status.sync.status} {.status.health.status}' 2>/dev/null || echo missing
}

# wait_app <name> <expected status> [seconds]: refreshes until app_status equals the expectation.
wait_app() {
  local name="$1" want="$2" seconds="${3:-180}" got=""
  for _ in $(seq 1 $((seconds / 5))); do
    refresh "$name"
    got=$(app_status "$name")
    [ "$got" = "$want" ] && return 0
    sleep 5
  done
  fail "$name is '$got', wanted '$want'"
}

# project_folder <name> [values lines]: values.yaml and an empty kustomization.
project_folder() {
  local name="$1"; shift
  mkdir -p "projects/$name/manifests"
  printf 'namespace: %s\n' "$name" > "projects/$name/values.yaml"
  for line in "$@"; do printf '%s\n' "$line" >> "projects/$name/values.yaml"; done
  printf 'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nresources: []\n' > "projects/$name/manifests/kustomization.yaml"
}

# add_resource <project> <file name> <yaml>: writes a manifest and lists it in the kustomization.
add_resource() {
  local project="$1" file="$2" body="$3" dir="projects/$1/manifests"
  printf '%s\n' "$body" > "$dir/$file"
  if grep -q '^resources: \[\]' "$dir/kustomization.yaml"; then
    sed -i "s/^resources: \[\]/resources:\n  - $file/" "$dir/kustomization.yaml"
  elif ! grep -q "  - $file\$" "$dir/kustomization.yaml"; then
    sed -i "s/^resources:/resources:\n  - $file/" "$dir/kustomization.yaml"
  fi
}

# deployment_yaml <name> <image> [args]: a Deployment that passes Pod Security restricted,
# with a readiness probe on 8080 and the rollout settings of the contract (SDD 4.5.6).
deployment_yaml() {
  local name="$1" image="$2" args="${3:-[netexec, --http-port=8080]}"
  cat <<EOF
apiVersion: apps/v1
kind: Deployment
metadata: { name: $name }
spec:
  replicas: 1
  strategy: { type: RollingUpdate, rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } }
  progressDeadlineSeconds: 600
  selector: { matchLabels: { app: $name } }
  template:
    metadata: { labels: { app: $name } }
    spec:
      securityContext: { runAsNonRoot: true, runAsUser: 65534, seccompProfile: { type: RuntimeDefault } }
      containers:
        - name: main
          image: $image
          args: $args
          ports: [{ containerPort: 8080 }]
          readinessProbe: { httpGet: { path: /, port: 8080 }, periodSeconds: 2 }
          resources: { requests: { cpu: 10m, memory: 32Mi }, limits: { memory: 64Mi } }
          securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }
---
apiVersion: v1
kind: Service
metadata: { name: $name }
spec:
  selector: { app: $name }
  ports: [{ port: 80, targetPort: 8080 }]
EOF
}
