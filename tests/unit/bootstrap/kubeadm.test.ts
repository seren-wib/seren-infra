import { isIP } from "node:net";
import { describe, expect, it } from "vitest";
import { parseAllDocuments } from "yaml";
import { cidrOverlap, reservedRanges } from "../../../tools/cidr/cidr";
import { envsubst, readRepoFile, tailnetAddress } from "./helpers";

function initDocs(values: Record<string, string>) {
  return parseAllDocuments(envsubst(readRepoFile("bootstrap/kubeadm/init.yaml"), values)).map((d) =>
    d.toJS(),
  );
}

const testValues = { CONTROL_PLANE_ENDPOINT: "cp.example.test", NODE_IP: tailnetAddress() };

describe("bootstrap/kubeadm/init.yaml", () => {
  it("FR-1, FR-2 the kubeadm init config uses a DNS name and keeps the control plane taint", () => {
    const docs = initDocs(testValues);
    const cluster = docs.find((d) => d.kind === "ClusterConfiguration");
    const init = docs.find((d) => d.kind === "InitConfiguration");
    const [host, port] = String(cluster.controlPlaneEndpoint).split(":");
    expect(isIP(host)).toBe(0);
    expect(host).toBe("cp.example.test");
    expect(port).toBe("6443");
    expect(init.nodeRegistration.taints).toContainEqual({
      key: "node-role.kubernetes.io/control-plane",
      effect: "NoSchedule",
    });
  });

  it("FR-3 the kubeadm init config puts the control plane on its Tailscale address", () => {
    const init = initDocs(testValues).find((d) => d.kind === "InitConfiguration");
    expect(init.localAPIEndpoint.advertiseAddress).toBe(testValues.NODE_IP);
    expect(init.nodeRegistration.kubeletExtraArgs).toContainEqual({
      name: "node-ip",
      value: testValues.NODE_IP,
    });
  });

  it("FR-1 the kubeadm init config has no placeholder other than the endpoint and node address", () => {
    const names = [...readRepoFile("bootstrap/kubeadm/init.yaml").matchAll(/\$\{([A-Z_]+)\}/g)].map(
      (m) => m[1],
    );
    expect(new Set(names)).toEqual(new Set(["CONTROL_PLANE_ENDPOINT", "NODE_IP"]));
  });

  it("NFR-13 the kubeadm config CIDRs overlap no reserved range", () => {
    const cluster = initDocs(testValues).find((d) => d.kind === "ClusterConfiguration");
    for (const cidr of [cluster.networking.podSubnet, cluster.networking.serviceSubnet]) {
      expect(reservedRanges.filter((r) => cidrOverlap(cidr, r))).toEqual([]);
    }
  });
});

describe("tools/cidr", () => {
  const cidr = (a: number, b: number, c: number, d: number, bits: number) =>
    `${[a, b, c, d].join(".")}/${bits}`;

  it("NFR-13 cidrOverlap finds overlaps with the reserved ranges", () => {
    expect(cidrOverlap(cidr(10, 32, 0, 0, 12), cidr(10, 96, 0, 0, 12))).toBe(false);
    expect(cidrOverlap(cidr(192, 168, 4, 0, 24), cidr(192, 168, 0, 0, 16))).toBe(true);
    expect(cidrOverlap(cidr(172, 20, 0, 0, 16), cidr(172, 16, 0, 0, 12))).toBe(true);
    expect(cidrOverlap(cidr(100, 100, 0, 0, 16), cidr(100, 64, 0, 0, 10))).toBe(true);
    // Just outside and just inside each range.
    expect(cidrOverlap(cidr(172, 32, 0, 0, 16), cidr(172, 16, 0, 0, 12))).toBe(false);
    expect(cidrOverlap(cidr(172, 31, 255, 0, 24), cidr(172, 16, 0, 0, 12))).toBe(true);
    expect(cidrOverlap(cidr(100, 128, 0, 0, 16), cidr(100, 64, 0, 0, 10))).toBe(false);
    expect(cidrOverlap(cidr(100, 127, 255, 0, 24), cidr(100, 64, 0, 0, 10))).toBe(true);
    expect(cidrOverlap(cidr(100, 63, 255, 0, 24), cidr(100, 64, 0, 0, 10))).toBe(false);
    expect(cidrOverlap(cidr(192, 169, 0, 0, 16), cidr(192, 168, 0, 0, 16))).toBe(false);
    expect(reservedRanges).toHaveLength(3);
  });
});
