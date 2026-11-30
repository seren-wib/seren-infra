import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseAllDocuments } from "yaml";
import { repoRoot } from "../bootstrap/helpers";

type Doc = { apiVersion: string; kind: string; metadata: { name: string; namespace?: string; labels?: Record<string, string> }; [k: string]: any };

const chart = join(repoRoot, "charts/project");
const fixture = (name: string) => join(repoRoot, "tests/fixtures/charts/project", `${name}.yaml`);

function helmTemplate(values: string) {
  return spawnSync("helm", ["template", "test", chart, "-f", fixture(values)], { encoding: "utf8" });
}

function render(values: string): Doc[] {
  const out = helmTemplate(values);
  expect(out.status, out.stderr).toBe(0);
  return parseAllDocuments(out.stdout)
    .map((d) => d.toJS() as Doc)
    .filter((d) => d !== null);
}

const ofKind = (docs: Doc[], kind: string) => docs.filter((d) => d.kind === kind);
const named = (docs: Doc[], kind: string, name: string) => {
  const doc = docs.find((d) => d.kind === kind && d.metadata.name === name);
  expect(doc, `${kind}/${name}`).toBeDefined();
  return doc!;
};

describe("charts/project", () => {
  it("FR-8 renders a namespace with one quota, one limit range and its network policies", () => {
    const base = render("defaults");
    expect(ofKind(base, "Namespace")).toHaveLength(1);
    expect(ofKind(base, "ResourceQuota")).toHaveLength(1);
    expect(ofKind(base, "LimitRange")).toHaveLength(1);
    expect(ofKind(base, "NetworkPolicy").map((d) => d.metadata.name).sort()).toEqual(["allow-dns", "default-deny"]);
    expect(ofKind(base, "CiliumNetworkPolicy")).toHaveLength(0);

    const withIngress = render("ingress");
    expect(ofKind(withIngress, "NetworkPolicy").map((d) => d.metadata.name).sort()).toEqual([
      "allow-dns",
      "allow-from-monitoring",
      "allow-from-test-other",
      "default-deny",
    ]);
    const fromGateway = named(withIngress, "CiliumNetworkPolicy", "allow-from-gateway");
    expect(fromGateway.spec.ingress).toEqual([{ fromEntities: ["ingress"] }]);
    const fromOther = named(withIngress, "NetworkPolicy", "allow-from-test-other");
    expect(fromOther.spec.ingress[0].from[0].namespaceSelector.matchLabels).toEqual({
      "kubernetes.io/metadata.name": "test-other",
    });
    // Every namespaced resource stays in the project namespace (DR-6).
    for (const doc of withIngress.filter((d) => d.kind !== "Namespace")) {
      expect(doc.metadata.namespace, `${doc.kind}/${doc.metadata.name}`).toBe("test-ingress");
    }
  });

  it("FR-8 rejects values that break the schema", () => {
    const out = helmTemplate("broken");
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/schema/i);
  });

  it("FR-9, FR-10 the default policy denies ingress and egress for every pod", () => {
    const deny = named(render("defaults"), "NetworkPolicy", "default-deny");
    expect(deny.spec.podSelector).toEqual({});
    expect([...deny.spec.policyTypes].sort()).toEqual(["Egress", "Ingress"]);
    expect(deny.spec.ingress).toBeUndefined();
    expect(deny.spec.egress).toBeUndefined();
  });

  it("FR-10 the dns policy allows only kube-dns on port 53", () => {
    const dns = named(render("defaults"), "NetworkPolicy", "allow-dns");
    expect(dns.spec.policyTypes).toEqual(["Egress"]);
    expect(dns.spec.ingress).toBeUndefined();
    expect(dns.spec.egress).toHaveLength(1);
    expect(dns.spec.egress[0].to).toEqual([
      {
        namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "kube-system" } },
        podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
      },
    ]);
    expect(dns.spec.egress[0].ports).toEqual([
      { port: 53, protocol: "UDP" },
      { port: 53, protocol: "TCP" },
    ]);
  });

  it("FR-11 the limit range carries the default requests and memory limit", () => {
    const [range] = ofKind(render("defaults"), "LimitRange");
    expect(range.spec.limits).toEqual([
      { type: "Container", defaultRequest: { cpu: "100m", memory: "128Mi" }, default: { memory: "256Mi" } },
    ]);
  });

  it("FR-12 the resource quota carries the chart defaults", () => {
    const [base] = ofKind(render("defaults"), "ResourceQuota");
    expect(base.spec.hard).toEqual({ "requests.cpu": "2", "requests.memory": "4Gi", "limits.memory": "8Gi", pods: "20" });
    const [changed] = ofKind(render("ingress"), "ResourceQuota");
    expect(changed.spec.hard).toEqual({ "requests.cpu": "1", "requests.memory": "2Gi", "limits.memory": "3Gi", pods: "5" });
  });

  it("NFR-21 labels the namespace with pod security restricted", () => {
    const [ns] = ofKind(render("defaults"), "Namespace");
    expect(ns.metadata.name).toBe("test-defaults");
    for (const mode of ["enforce", "warn", "audit"]) {
      expect(ns.metadata.labels?.[`pod-security.kubernetes.io/${mode}`]).toBe("restricted");
    }
  });

  it("NFR-22 NFR-23 renders a default service account without a token and no role bindings", () => {
    const docs = render("ingress");
    const sa = named(docs, "ServiceAccount", "default");
    expect(sa.automountServiceAccountToken).toBe(false);
    for (const kind of ["Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding"]) {
      expect(ofKind(docs, kind)).toHaveLength(0);
    }
  });

  it("FR-16 leaves the HTTPRoute to the encrypted file next to the values", () => {
    expect(ofKind(render("route"), "HTTPRoute")).toHaveLength(0);
  });

  it("FR-18 renders an L7 policy only when l7Flow is on", () => {
    const l7 = (docs: Doc[]) =>
      ofKind(docs, "CiliumNetworkPolicy").filter((d) =>
        (d.spec.ingress ?? []).some((rule: any) => rule.toPorts?.some((p: any) => p.rules?.http)),
      );
    for (const values of ["defaults", "ingress", "route"]) expect(l7(render(values))).toHaveLength(0);
    const [policy, ...rest] = l7(render("l7flow"));
    expect(rest).toHaveLength(0);
    expect(policy.metadata.namespace).toBe("test-l7");
    expect(policy.spec.ingress).toEqual([
      { fromEntities: ["ingress"], toPorts: [{ ports: [{ port: "8080", protocol: "TCP" }], rules: { http: [{}] } }] },
    ]);
  });

  it("FR-17 rejects route.accessLog true because Envoy access log is off cluster-wide", () => {
    const out = spawnSync("helm", ["template", "test", chart, "-f", fixture("route"), "--set", "route.accessLog=true"], {
      encoding: "utf8",
    });
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/accessLog/i);
  });

  describe("build namespace", () => {
    const inNs = (docs: Doc[], ns: string) => docs.filter((d) => d.metadata.namespace === ns);

    it("NFR-26 renders no build namespace unless build.enabled is on", () => {
      for (const values of ["defaults", "ingress", "route", "l7flow"]) {
        const names = ofKind(render(values), "Namespace").map((d) => d.metadata.name);
        expect(names, values).toHaveLength(1);
        expect(names[0].endsWith("-build"), values).toBe(false);
      }
    });

    it("NFR-26 labels the build namespace privileged for enforce, restricted for warn and audit, and marks it for the admission policy", () => {
      const docs = render("build");
      expect(ofKind(docs, "Namespace").map((d) => d.metadata.name).sort()).toEqual(["test-build", "test-build-build"]);
      const project = named(docs, "Namespace", "test-build");
      for (const mode of ["enforce", "warn", "audit"]) {
        expect(project.metadata.labels?.[`pod-security.kubernetes.io/${mode}`]).toBe("restricted");
      }
      expect(project.metadata.labels?.["seren-infra/build"]).toBeUndefined();
      const build = named(docs, "Namespace", "test-build-build");
      expect(build.metadata.labels).toMatchObject({
        "pod-security.kubernetes.io/enforce": "privileged",
        "pod-security.kubernetes.io/warn": "restricted",
        "pod-security.kubernetes.io/audit": "restricted",
        "seren-infra/build": "true",
      });
    });

    it("NFR-26 FR-9 FR-10 the build namespace starts from deny-all with kube-dns and its own egress, and takes no ingress", () => {
      const docs = render("build");
      const build = inNs(docs, "test-build-build");
      expect(ofKind(build, "NetworkPolicy").map((d) => d.metadata.name).sort()).toEqual(["allow-dns", "default-deny"]);
      const cnps = ofKind(build, "CiliumNetworkPolicy");
      expect(cnps.map((d) => d.metadata.name)).toEqual(["allow-egress-fqdn"]);
      expect(cnps[0].spec.ingress).toBeUndefined();
      expect(cnps[0].spec.egress[1].toFQDNs).toEqual([{ matchName: "github.com" }, { matchPattern: "*.example.com" }]);
      // The project namespace keeps its own egress and does not get the build destinations.
      const projectFqdn = named(inNs(docs, "test-build"), "CiliumNetworkPolicy", "allow-egress-fqdn");
      expect(projectFqdn.spec.egress[1].toFQDNs).toEqual([{ matchName: "api.example.org" }]);
    });

    it("NFR-26 NFR-22 NFR-23 the build namespace has its own quota, limit range and a default service account without a token", () => {
      const docs = render("build");
      const build = inNs(docs, "test-build-build");
      const [quota, ...moreQuotas] = ofKind(build, "ResourceQuota");
      expect(moreQuotas).toHaveLength(0);
      expect(quota.spec.hard).toEqual({ "requests.cpu": "1", "requests.memory": "2Gi", "limits.memory": "4Gi", pods: "3" });
      expect(ofKind(build, "LimitRange")).toHaveLength(1);
      expect(named(build, "ServiceAccount", "default").automountServiceAccountToken).toBe(false);
      for (const kind of ["Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding"]) {
        expect(ofKind(docs, kind)).toHaveLength(0);
      }
    });

    it("NFR-26 FR-8 projects/kibotos-blog renders its project namespace and its build namespace", () => {
      const out = spawnSync("helm", ["template", "kibotos-blog", chart, "-f", join(repoRoot, "projects/kibotos-blog/values.yaml")], {
        encoding: "utf8",
      });
      expect(out.status, out.stderr).toBe(0);
      const docs = parseAllDocuments(out.stdout).map((d) => d.toJS() as Doc).filter((d) => d !== null);
      expect(ofKind(docs, "Namespace").map((d) => d.metadata.name).sort()).toEqual(["kibotos-blog", "kibotos-blog-build"]);
      expect(named(docs, "Namespace", "kibotos-blog-build").metadata.labels?.["seren-infra/build"]).toBe("true");
    });

    it("NFR-26 rejects build values outside the schema", () => {
      const out = helmTemplate("build-broken");
      expect(out.status).not.toBe(0);
      expect(out.stderr).toMatch(/schema/i);
    });
  });
});
