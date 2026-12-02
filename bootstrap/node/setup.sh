#!/usr/bin/env bash
# Node base setup for every cluster node: control plane, homelab, Google Cloud, AWS
# (SDD 4.1.3, SIP 3.4 step 1, SIP 3.5 step 2). Run as root on Ubuntu Server 26.04 LTS:
#   sudo bash setup.sh
# A node that is not in the tailnet yet needs a one-time auth key with tag:k8s-node
# (SDD 10). Pass it as TS_AUTHKEY or type it at the prompt. It is not stored.
# A node already in the tailnet with tag:k8s-node skips `tailscale up`.
set -euo pipefail

K8S_MINOR="v1.36"                      # SIP 1.2. Same minor as kubernetesVersion in init.yaml
NODE_TAG="tag:k8s-node"
POD_CIDR="${POD_CIDR:-10.32.0.0/12}"   # podSubnet in bootstrap/kubeadm/init.yaml
ROOT="${SETUP_ROOT:-}"                 # tests write files under a temporary root

log() { printf '[setup] %s\n' "$*"; }
die() { printf '[setup] error: %s\n' "$*" >&2; exit 1; }

# Prints tagged, other or none.
node_tailnet_state() {
  local status
  status="$(tailscale status --json --peers=false 2>/dev/null || true)"
  if ! grep -Eq '"BackendState": *"Running"' <<<"$status"; then
    echo none
  elif grep -q "\"${NODE_TAG}\"" <<<"$status"; then
    echo tagged
  else
    echo other
  fi
}

disable_swap() {
  swapoff -a
  if [ -f "$ROOT/etc/fstab" ]; then
    sed -i -E '/^[^#]\S*\s+\S+\s+swap\s/ s/^/#/' "$ROOT/etc/fstab"
  fi
}

configure_kernel() {
  mkdir -p "$ROOT/etc/modules-load.d" "$ROOT/etc/sysctl.d"
  printf 'overlay\nbr_netfilter\n' > "$ROOT/etc/modules-load.d/k8s.conf"
  cat > "$ROOT/etc/sysctl.d/99-kubernetes.conf" <<'EOF'
net.ipv4.ip_forward = 1
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
EOF
  modprobe overlay
  modprobe br_netfilter
  sysctl --system >/dev/null
}

install_packages() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q containerd open-iscsi nfs-common ufw apt-transport-https ca-certificates curl gpg
}

configure_containerd() {
  local config="$ROOT/etc/containerd/config.toml"
  mkdir -p "$(dirname "$config")"
  containerd config default > "$config"
  if [ "$(grep -c 'SystemdCgroup = false' "$config")" != 1 ]; then
    die "containerd default config has no single 'SystemdCgroup = false' line to change"
  fi
  sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' "$config"
}

install_kubernetes() {
  local keyring="$ROOT/etc/apt/keyrings/kubernetes-apt-keyring.gpg"
  mkdir -p "$(dirname "$keyring")"
  curl -fsSL "https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/Release.key" | gpg --batch --yes --dearmor -o "$keyring"
  echo "deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/ /" \
    > "$ROOT/etc/apt/sources.list.d/kubernetes.list"
  apt-get update -q
  apt-get install -y -q kubelet kubeadm kubectl
  apt-mark hold kubelet kubeadm kubectl
  systemctl enable kubelet
}

install_tailscale() {
  local codename
  codename="$(. /etc/os-release && echo "$VERSION_CODENAME")"
  mkdir -p "$ROOT/usr/share/keyrings"
  curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${codename}.noarmor.gpg" \
    > "$ROOT/usr/share/keyrings/tailscale-archive-keyring.gpg"
  curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${codename}.tailscale-keyring.list" \
    > "$ROOT/etc/apt/sources.list.d/tailscale.list"
  apt-get update -q
  apt-get install -y -q tailscale
}

join_tailnet() {
  local key="${TS_AUTHKEY:-}"
  if [ -z "$key" ]; then
    read -rsp "Tailscale auth key (${NODE_TAG}, one-time): " key
    echo
  fi
  [ -n "$key" ] || die "no auth key"
  # Tailscale SSH stays off: node SSH is sshd (SDD 4.8.3).
  tailscale up --auth-key="$key" --advertise-tags="$NODE_TAG" --ssh=false
}

configure_sshd() {
  local address="$1"
  mkdir -p "$ROOT/etc/ssh/sshd_config.d" \
    "$ROOT/etc/systemd/system/ssh.socket.d" "$ROOT/etc/systemd/system/ssh.service.d"
  cat > "$ROOT/etc/ssh/sshd_config.d/10-tailscale-only.conf" <<EOF
# bootstrap/node/setup.sh: sshd only on the Tailscale address (SDD 4.1.3, NFR-2)
ListenAddress ${address}:22
EOF
  # The Tailscale address appears after boot, so let the socket bind before it exists.
  cat > "$ROOT/etc/systemd/system/ssh.socket.d/10-freebind.conf" <<'EOF'
[Socket]
FreeBind=yes
EOF
  # Without socket activation sshd binds itself: start after tailscaled and retry.
  cat > "$ROOT/etc/systemd/system/ssh.service.d/10-after-tailscale.conf" <<'EOF'
[Unit]
After=tailscaled.service
Wants=tailscaled.service

[Service]
Restart=on-failure
RestartSec=5
EOF
}

apply_sshd() {
  sshd -t
  systemctl daemon-reload
  if systemctl is-enabled --quiet ssh.socket 2>/dev/null; then
    systemctl restart ssh.socket
  fi
  systemctl restart ssh.service
}

configure_ufw() {
  local pod_cidr="$1"
  ufw default deny incoming
  ufw default allow outgoing
  ufw default deny routed
  # Rules from an earlier server setup that opened SSH to every interface.
  ufw delete allow OpenSSH >/dev/null 2>&1 || true
  ufw delete allow 22/tcp >/dev/null 2>&1 || true
  ufw delete allow 22 >/dev/null 2>&1 || true
  ufw allow in on tailscale0
  # Pods reach the host (kubelet, API server endpoints) and other nodes through Cilium.
  ufw allow from "$pod_cidr"
  ufw route allow from "$pod_cidr"
  ufw route allow to "$pod_cidr"
  # tailscaled learns the peer CiliumInternalIP (inside the pod CIDR) as an endpoint. The Cilium
  # tunnel runs over Tailscale, so using it breaks the node path for seconds (SDD 12.1, 2026-12-02).
  # The drop sits in before.rules: a ufw user rule comes after the ESTABLISHED accept and never
  # sees the UDP flow tailscaled already has open.
  local before="$ROOT/etc/ufw/before.rules"
  if [ -f "$before" ] && ! grep -q "tailscale-pod-cidr" "$before"; then
    sed -i "0,/^-A ufw-before-output/s||# tailscale-pod-cidr: no Tailscale endpoint inside the pod CIDR\n-A ufw-before-output -p udp -d ${pod_cidr} --dport 41641 -j DROP\n&|" "$before"
  fi
  ufw --force enable
}

# tailscaled turns net.ipv4.conf.all.src_valid_mark on whenever it manages netfilter (its connmark
# rp_filter workaround, for strict rp_filter and exit nodes; these nodes use neither). With it on, the
# kernel checks the source of a Pod's reply to the Gateway proxy with Cilium's proxy mark, finds the
# "local default" route of that mark and drops the reply, so every Gateway request ends in 503 (SDD 12.1).
configure_src_valid_mark() {
  mkdir -p "$ROOT/etc/systemd/system"
  cat > "$ROOT/etc/systemd/system/seren-src-valid-mark.service" <<'UNIT'
[Unit]
Description=Keep net.ipv4.conf.all.src_valid_mark at 0 (Cilium Gateway with Tailscale)
After=tailscaled.service

[Service]
ExecStart=/bin/sh -c 'while :; do [ "$$(sysctl -n net.ipv4.conf.all.src_valid_mark)" = 0 ] || { sysctl -qw net.ipv4.conf.all.src_valid_mark=0; echo "set src_valid_mark back to 0"; }; sleep 5; done'
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable --now seren-src-valid-mark.service
}

# Cilium puts the sender's identity in the packet mark, and the VXLAN packet that carries it keeps the
# mark. reserved:ingress is identity 8, which gives 0x80000: Tailscale's bypass mark. Its rules send that
# mark to the main table, so the Gateway proxy's packets to a Pod on another node left through the
# physical NIC and were lost. VXLAN between nodes belongs on the tailnet, so look up table 52 first (SDD 12.1).
configure_vxlan_route() {
  mkdir -p "$ROOT/etc/systemd/system"
  cat > "$ROOT/etc/systemd/system/seren-vxlan-route.service" <<'UNIT'
[Unit]
Description=Route Cilium VXLAN over the tailnet whatever its packet mark (Cilium Gateway with Tailscale)
After=tailscaled.service

[Service]
ExecStart=/bin/sh -c 'while :; do ip rule show priority 5190 | grep -q "dport 8472" || { ip rule add priority 5190 ipproto udp dport 8472 lookup 52 && echo "added the VXLAN rule"; }; sleep 5; done'
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable --now seren-vxlan-route.service
}

main() {
  [ "$(id -u)" = 0 ] || die "run as root"
  grep -q '^ID=ubuntu' /etc/os-release || die "Ubuntu only (SIP 1.1)"

  local state="none"
  if command -v tailscale >/dev/null; then
    state="$(node_tailnet_state)"
  fi
  if [ "$state" = other ]; then
    die "this node is in the tailnet without ${NODE_TAG}. Retag it first (SIP 3.5 step 2)"
  fi

  log "swap"; disable_swap
  log "kernel modules and sysctl"; configure_kernel
  log "packages"; install_packages
  log "containerd"; configure_containerd; systemctl restart containerd
  log "kubelet, kubeadm, kubectl ${K8S_MINOR}"; install_kubernetes

  if [ "$state" = tagged ]; then
    log "tailscale: already in the tailnet with ${NODE_TAG}, skipping tailscale up"
  else
    log "tailscale"
    command -v tailscale >/dev/null || install_tailscale
    join_tailnet
  fi

  local address
  address="$(tailscale ip -4 | head -n1)"
  [ -n "$address" ] || die "no Tailscale IPv4 address"

  log "sshd on ${address}"; configure_sshd "$address"; apply_sshd
  ss -Htln "sport = :22" | grep -q "${address}:22" || die "sshd is not listening on ${address}:22"
  log "ufw"; configure_ufw "$POD_CIDR"
  log "src_valid_mark"; configure_src_valid_mark
  log "VXLAN route"; configure_vxlan_route
  log "done. Node IP ${address}"
}

if [ "${SETUP_SH_LIB:-}" != 1 ]; then
  main "$@"
fi
