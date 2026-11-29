import { isIP } from "node:net";
import { describe, expect, it } from "vitest";
import { parseAllDocuments } from "yaml";
import { envsubst, readRepoFile, tailnetAddress } from "./helpers";

const joinFile = "bootstrap/kubeadm/join.yaml";

const testValues = {
  CONTROL_PLANE_ENDPOINT: "cp.example.test",
  NODE_IP: tailnetAddress(),
  JOIN_TOKEN: "abcdef.0123456789abcdef",
  CA_CERT_HASH: `sha256:${"0".repeat(64)}`,
  PROVIDER: "homelab",
  STORAGE: "local-disk",
};

function joinDoc() {
  const docs = parseAllDocuments(envsubst(readRepoFile(joinFile), testValues)).map((d) => d.toJS());
  return docs.find((d) => d.kind === "JoinConfiguration");
}

describe("bootstrap/kubeadm/join.yaml", () => {
  it("FR-3, FR-4 the join config sets the node ip and both labels", () => {
    const args = joinDoc().nodeRegistration.kubeletExtraArgs;
    expect(args).toContainEqual({ name: "node-ip", value: testValues.NODE_IP });
    expect(args).toContainEqual({ name: "node-labels", value: "provider=homelab,storage=local-disk" });
  });

  it("FR-1 the join config reaches the API server by the DNS name", () => {
    const discovery = joinDoc().discovery.bootstrapToken;
    const [host, port] = String(discovery.apiServerEndpoint).split(":");
    expect(isIP(host)).toBe(0);
    expect(host).toBe("cp.example.test");
    expect(port).toBe("6443");
    expect(discovery.caCertHashes).toEqual([testValues.CA_CERT_HASH]);
    expect(discovery.unsafeSkipCAVerification ?? false).toBe(false);
  });

  it("FR-1 the join config has only the listed placeholders", () => {
    const names = [...readRepoFile(joinFile).matchAll(/\$\{([A-Z_]+)\}/g)].map((m) => m[1]);
    expect(new Set(names)).toEqual(new Set(Object.keys(testValues)));
  });
});
