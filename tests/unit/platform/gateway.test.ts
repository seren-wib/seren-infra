import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

const doc = (path: string): any => parse(readRepoFile(path));

describe("platform/gateway", () => {
  it("FR-16 declares one Gateway edge with one HTTP listener open to every namespace", () => {
    const docs = parseAllDocuments(readRepoFile("platform/gateway/gateway.yaml")).map((d) => d.toJS());
    expect(docs).toHaveLength(1); // GatewayClass cilium comes from the Cilium chart
    const [gateway] = docs;
    expect(gateway.kind).toBe("Gateway");
    expect(gateway.metadata).toMatchObject({ name: "edge", namespace: "gateway" });
    expect(gateway.spec.gatewayClassName).toBe("cilium");
    expect(gateway.spec.listeners).toEqual([
      { name: "http", protocol: "HTTP", port: 80, allowedRoutes: { namespaces: { from: "All" } } },
    ]);
  });
});

describe("projects/test-smoke", () => {
  const base = "projects/test-smoke";

  it("FR-16 the HTTPRoute matches the route values and attaches to Gateway edge", () => {
    const values = doc(`${base}/values.yaml`);
    const route = doc(`${base}/${values.route.hostnamesFile}`);
    expect(route.kind).toBe("HTTPRoute");
    expect(route.metadata.namespace).toBe(values.namespace);
    expect(route.spec.parentRefs).toEqual([{ name: "edge", namespace: "gateway" }]);
    expect(route.spec.rules).toEqual([{ backendRefs: [{ name: values.route.service, port: values.route.port }] }]);
    expect(values.ingressFrom).toContain("gateway");
  });

  it("DR-2 FR-16 the HTTPRoute hostnames are encrypted and KSOPS decrypts the file", () => {
    const values = doc(`${base}/values.yaml`);
    const route = doc(`${base}/${values.route.hostnamesFile}`);
    expect(route.sops).toBeDefined();
    for (const host of route.spec.hostnames) expect(host).toMatch(/^ENC\[/);
    const generator = doc(`${base}/manifests/ksops.yaml`);
    expect(generator.kind).toBe("ksops");
    expect(generator.files).toEqual([`../${values.route.hostnamesFile}`]);
    expect(doc(`${base}/manifests/kustomization.yaml`).generators).toEqual(["ksops.yaml"]);
  });

  it("NFR-21 the test workload runs two replicas under the restricted pod security level", () => {
    const deployment = doc(`${base}/manifests/deployment.yaml`);
    expect(deployment.spec.replicas).toBe(2);
    const pod = deployment.spec.template.spec;
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(pod.securityContext).toMatchObject({ runAsNonRoot: true, seccompProfile: { type: "RuntimeDefault" } });
    for (const container of pod.containers) {
      expect(container.securityContext).toMatchObject({ allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } });
      expect(container.image).toMatch(/:\d+\.\d+\.\d+/);
    }
  });
});
