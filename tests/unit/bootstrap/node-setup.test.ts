import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseAllDocuments } from "yaml";
import { readRepoFile, runSetupFunction, stub, tailnetAddress, tempDir } from "./helpers";

function tailscaleStatus(state: string, tags: string[] | null): string {
  return JSON.stringify(
    { BackendState: state, Self: { HostName: "test-node", ...(tags ? { Tags: tags } : {}) } },
    null,
    2,
  );
}

function tailnetState(status: string): string {
  const bin = join(tempDir(), "bin");
  stub(bin, "tailscale", status);
  return runSetupFunction("node_tailnet_state", [], { binDir: bin, root: tempDir() }).stdout.trim();
}

describe("bootstrap/node/setup.sh", () => {
  it("FR-14 the node setup script installs no cloudflared", () => {
    const lines = readRepoFile("bootstrap/node/setup.sh")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("#"));
    expect(lines.filter((line) => line.includes("cloudflared"))).toEqual([]);
  });

  it("FR-3 the node setup script skips tailscale up on a node already tagged in the tailnet", () => {
    expect(tailnetState(tailscaleStatus("Running", ["tag:k8s-node"]))).toBe("tagged");
  });

  it("FR-3 the node setup script stops on a node in the tailnet under another tag", () => {
    expect(tailnetState(tailscaleStatus("Running", ["tag:server"]))).toBe("other");
    expect(tailnetState(tailscaleStatus("Running", null))).toBe("other");
  });

  it("FR-3 the node setup script joins a node that is not in the tailnet yet", () => {
    expect(tailnetState(tailscaleStatus("NeedsLogin", null))).toBe("none");
  });

  it("FR-3 the node setup script comments out swap entries and leaves the rest of fstab", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    stub(bin, "swapoff");
    mkdirSync(join(root, "etc"), { recursive: true });
    const fstab = [
      "LABEL=cloudimg-rootfs / ext4 discard,errors=remount-ro 0 1",
      "/swap.img none swap sw 0 0",
      "# /old none swap sw 0 0",
      "",
    ].join("\n");
    writeFileSync(join(root, "etc/fstab"), fstab);
    const result = runSetupFunction("disable_swap", [], { binDir: bin, root });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readFileSync(join(root, "etc/fstab"), "utf8").split("\n")).toEqual([
      "LABEL=cloudimg-rootfs / ext4 discard,errors=remount-ro 0 1",
      "#/swap.img none swap sw 0 0",
      "# /old none swap sw 0 0",
      "",
    ]);
  });

  it("FR-3 the node setup script sets the systemd cgroup driver in containerd", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    const defaults = [
      "version = 3",
      "[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.runc.options]",
      "  BinaryName = ''",
      "  SystemdCgroup = false",
    ].join("\n");
    stub(bin, "containerd", defaults);
    const result = runSetupFunction("configure_containerd", [], { binDir: bin, root });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const config = readFileSync(join(root, "etc/containerd/config.toml"), "utf8");
    expect(config.match(/SystemdCgroup = true/g)).toHaveLength(1);
    expect(config).not.toContain("SystemdCgroup = false");
  });

  it("FR-3 the node setup script fails when containerd has no cgroup setting to change", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    stub(bin, "containerd", "version = 3");
    const result = runSetupFunction("configure_containerd", [], { binDir: bin, root });
    expect(result.status).not.toBe(0);
  });

  it("NFR-2 the node setup script makes sshd listen on the Tailscale address only", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    const address = tailnetAddress();
    const result = runSetupFunction("configure_sshd", [address], { binDir: bin, root });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const conf = readFileSync(join(root, "etc/ssh/sshd_config.d/10-tailscale-only.conf"), "utf8");
    expect(conf.split("\n").filter((l) => l.startsWith("ListenAddress"))).toEqual([
      `ListenAddress ${address}:22`,
    ]);
    // sshd must be able to bind before tailscale0 has its address at boot.
    expect(
      readFileSync(join(root, "etc/systemd/system/ssh.socket.d/10-freebind.conf"), "utf8"),
    ).toContain("FreeBind=yes");
    expect(existsSync(join(root, "etc/systemd/system/ssh.service.d/10-after-tailscale.conf"))).toBe(
      true,
    );
  });

  it("NFR-2 the node setup script lets in only tailscale0 and the pod network", () => {
    const bin = join(tempDir(), "bin");
    const log = stub(bin, "ufw");
    const result = runSetupFunction("configure_ufw", ["10.32.0.0/12"], {
      binDir: bin,
      root: tempDir(),
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const calls = readFileSync(log, "utf8").trim().split("\n");
    expect(calls).toContain("default deny incoming");
    expect(calls).toContain("default deny routed");
    expect(calls).toContain("allow in on tailscale0");
    expect(calls.at(-1)).toBe("--force enable");
    const opens = calls.filter((c) => /^(route )?allow\b/.test(c));
    expect(opens).toEqual([
      "allow in on tailscale0",
      "allow from 10.32.0.0/12",
      "route allow from 10.32.0.0/12",
      "route allow to 10.32.0.0/12",
    ]);
  });

  it("NFR-2 the node setup script drops Tailscale UDP to the pod CIDR before the ESTABLISHED accept", () => {
    const bin = join(tempDir(), "bin");
    stub(bin, "ufw");
    const root = tempDir();
    mkdirSync(join(root, "etc/ufw"), { recursive: true });
    const before = join(root, "etc/ufw/before.rules");
    writeFileSync(
      before,
      [
        "*filter",
        ":ufw-before-output - [0:0]",
        "-A ufw-before-output -o lo -j ACCEPT",
        "-A ufw-before-output -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT",
        "COMMIT",
        "",
      ].join("\n"),
    );
    for (let i = 0; i < 2; i++) {
      const result = runSetupFunction("configure_ufw", ["10.32.0.0/12"], { binDir: bin, root });
      expect(result.status).toBe(0);
    }
    const lines = readFileSync(before, "utf8").split("\n");
    const drop = "-A ufw-before-output -p udp -d 10.32.0.0/12 --dport 41641 -j DROP";
    expect(lines.filter((l) => l === drop)).toHaveLength(1);
    expect(lines.indexOf(drop)).toBeLessThan(lines.findIndex((l) => l.includes("ESTABLISHED")));
  });

  it("NFR-13 the node setup script uses the pod CIDR of the kubeadm config", () => {
    const script = readRepoFile("bootstrap/node/setup.sh");
    const docs = parseAllDocuments(readRepoFile("bootstrap/kubeadm/init.yaml")).map((d) => d.toJS());
    const cluster = docs.find((d) => d.kind === "ClusterConfiguration");
    expect(script).toContain(`POD_CIDR="\${POD_CIDR:-${cluster.networking.podSubnet}}"`);
  });

  it("FR-16 the node setup script keeps src_valid_mark off so the Gateway gets Pod replies", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    const log = stub(bin, "systemctl");
    const result = runSetupFunction("configure_src_valid_mark", [], { binDir: bin, root });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const unit = readFileSync(join(root, "etc/systemd/system/seren-src-valid-mark.service"), "utf8");
    // tailscaled sets the value to 1 whenever it turns netfilter on, so a one-time sysctl does not last.
    expect(unit).toContain("sysctl -qw net.ipv4.conf.all.src_valid_mark=0");
    expect(unit).toMatch(/while .*sleep \d+/);
    expect(unit).toContain("Restart=always");
    expect(unit).toContain("WantedBy=multi-user.target");
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual([
      "daemon-reload",
      "enable --now seren-src-valid-mark.service",
    ]);
    const script = readRepoFile("bootstrap/node/setup.sh");
    expect(script.slice(script.indexOf("main() {"))).toContain("configure_src_valid_mark");
  });

  it("FR-13 the node setup script routes VXLAN over the tailnet whatever mark the packet carries", () => {
    const root = tempDir();
    const bin = join(tempDir(), "bin");
    const log = stub(bin, "systemctl");
    const result = runSetupFunction("configure_vxlan_route", [], { binDir: bin, root });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const unit = readFileSync(join(root, "etc/systemd/system/seren-vxlan-route.service"), "utf8");
    // Cilium's mark for identity 8 (reserved:ingress) equals Tailscale's bypass mark 0x80000, so the rule
    // has to come before Tailscale's rules (5210 and up) and send VXLAN to Tailscale's table 52.
    expect(unit).toContain("ip rule add priority 5190 ipproto udp dport 8472 lookup 52");
    expect(unit).toMatch(/while .*sleep \d+/); // systemd-networkd may drop rules it did not make
    expect(unit).toContain("Restart=always");
    expect(unit).toContain("WantedBy=multi-user.target");
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual([
      "daemon-reload",
      "enable --now seren-vxlan-route.service",
    ]);
    const script = readRepoFile("bootstrap/node/setup.sh");
    expect(script.slice(script.indexOf("main() {"))).toContain("configure_vxlan_route");
  });
});
