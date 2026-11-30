import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile, repoRoot } from "./helpers";

type Doc = { kind: string; metadata: { name: string; namespace?: string; annotations?: Record<string, string> }; spec: any };

const docs = (path: string): Doc[] => parseAllDocuments(readRepoFile(path)).map((d) => d.toJS() as Doc);
const find = (path: string, kind: string, name: string) => {
  const doc = docs(path).find((d) => d.kind === kind && d.metadata.name === name);
  expect(doc, `${kind}/${name} in ${path}`).toBeDefined();
  return doc!;
};
const values = () => parse(readRepoFile("bootstrap/argocd/values.yaml"));
const repoURL = "https://github.com/seren-wib/seren-infra";
const appProjectChart = join(repoRoot, "charts/appproject");
const renderAppProject = (name: string, url = repoURL) =>
  spawnSync("helm", ["template", "test", appProjectChart, "--set", `name=${name}`, "--set", `repoURL=${url}`], {
    encoding: "utf8",
  });

const expectedPlatformNamespaces = [
  "argocd",
  "backup",
  "backup-content",
  "cilium-secrets",
  "cloudflared",
  "default",
  "gateway",
  "kube-node-lease",
  "kube-public",
  "kube-system",
  "local-path-storage",
  "monitoring",
  "storage",
  "velero",
];

describe("Argo CD setup", () => {
  it("FR-27 the projects ApplicationSet makes one isolated Application per projects folder", () => {
    const appProjects = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "project-appprojects");
    expect(appProjects.spec.goTemplate).toBe(true);
    expect(appProjects.spec.generators[0].git).toEqual({
      repoURL,
      revision: "main",
      directories: [{ path: "projects/*" }],
    });
    const projApp = appProjects.spec.template;
    expect(projApp.metadata.name).toBe("appproject-{{ .path.basename }}");
    expect(projApp.metadata.finalizers).toBeUndefined();
    expect(appProjects.spec.syncPolicy).toEqual({ preserveResourcesOnDeletion: true });
    expect(projApp.spec.project).toBe("appprojects");
    expect(projApp.spec.source.repoURL).toBe(repoURL);
    expect(projApp.spec.source.path).toBe("charts/appproject");
    expect(projApp.spec.source.helm.parameters).toEqual([
      { name: "name", value: "{{ .path.basename }}" },
      { name: "repoURL", value: repoURL },
    ]);
    expect(projApp.spec.destination).toEqual({ server: "https://kubernetes.default.svc", namespace: "argocd" });

    const set = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(set.spec.syncPolicy).toBeUndefined();
    expect(set.spec.goTemplate).toBe(true);
    const git = set.spec.generators[0].git;
    expect(git.repoURL).toBe(repoURL);
    expect(git.revision).toBe("main");
    expect(git.directories).toEqual([{ path: "projects/*" }]);

    const app = set.spec.template;
    expect(app.metadata.name).toBe("{{ .path.basename }}");
    expect(app.spec.project).toBe("project-{{ .path.basename }}");
    expect(app.spec.destination).toEqual({ server: "https://kubernetes.default.svc", namespace: "{{ .path.basename }}" });
    const [chart, manifests] = app.spec.sources;
    expect(chart.path).toBe("charts/project");
    expect(chart.helm.valueFiles).toEqual(["../../projects/{{ .path.basename }}/values.yaml"]);
    expect(manifests.path).toBe("projects/{{ .path.basename }}/manifests");
    for (const source of app.spec.sources) expect(source.repoURL).toBe(repoURL);
  });

  it("FR-28, FR-29 project and platform Applications sync on their own with prune and without self heal", () => {
    for (const name of ["project-appprojects", "projects", "platform"]) {
      const policy = find("platform/argocd/applicationsets.yaml", "ApplicationSet", name).spec.template.spec.syncPolicy;
      expect(policy.automated, name).toEqual({ prune: true, selfHeal: false });
    }
    const projects = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(projects.spec.template.spec.syncPolicy.syncOptions).toContain("CreateNamespace=false");
  });

  it("FR-27 removing a project folder removes its resources, but removing the ApplicationSets file does not", () => {
    const projects = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(projects.spec.template.metadata.finalizers).toEqual(["resources-finalizer.argocd.argoproj.io"]);
    for (const name of ["project-appprojects", "projects", "platform"]) {
      const set = find("platform/argocd/applicationsets.yaml", "ApplicationSet", name);
      expect(set.metadata.annotations?.["argocd.argoproj.io/sync-options"], name).toBe("Prune=false");
    }
  });

  it("DR-1 the platform ApplicationSet covers every platform folder but Argo CD itself", () => {
    const git = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "platform").spec.generators[0].git;
    expect(git.directories).toEqual([{ path: "platform/*" }, { path: "platform/argocd", exclude: true }]);
    const self = find("platform/argocd/argocd.yaml", "Application", "argocd");
    expect(self.spec.sources[0].chart).toBe("argo-cd");
    expect(self.spec.sources[0].helm.valueFiles).toEqual(["$values/bootstrap/argocd/values.yaml"]);
    const root = find("bootstrap/argocd/root.yaml", "Application", "root");
    expect(root.spec.source.path).toBe("platform/argocd");
  });

  it("FR-30 the repo server runs KSOPS with the age key from sops-age", () => {
    const v = values();
    expect(v.configs.cm["kustomize.buildOptions"]).toContain("--enable-alpha-plugins");
    expect(v.configs.cm["kustomize.buildOptions"]).toContain("--enable-exec");
    const repo = v.repoServer;
    expect(repo.initContainers.map((c: any) => c.image)).toContainEqual(expect.stringMatching(/^viaductoss\/ksops:v\d+\.\d+\.\d+$/));
    // The KSOPS image names its user (nonroot), so runAsNonRoot needs a numeric user to pass.
    const ksops = repo.initContainers.find((c: any) => c.name === "install-ksops");
    expect(ksops.securityContext.runAsNonRoot).toBe(true);
    expect(Number.isInteger(ksops.securityContext.runAsUser) && ksops.securityContext.runAsUser > 0).toBe(true);
    expect(repo.volumes).toContainEqual({ name: "sops-age", secret: { secretName: "sops-age" } });
    const keyMount = repo.volumeMounts.find((m: any) => m.name === "sops-age");
    const keyFile = repo.env.find((e: any) => e.name === "SOPS_AGE_KEY_FILE");
    expect(keyFile.value).toBe(`${keyMount.mountPath}/keys.txt`);
  });

  it("FR-33 the Argo CD server is not exposed outside the cluster", () => {
    const server = values().server ?? {};
    expect(server.service?.type ?? "ClusterIP").toBe("ClusterIP");
    expect(server.ingress?.enabled ?? false).toBe(false);
  });

  it("DR-6, NFR-23, NFR-26 removes the wildcard projects AppProject and restricts appprojects to AppProject in argocd", () => {
    const all = docs("platform/argocd/projects.yaml");
    expect(all.find((d) => d.kind === "AppProject" && d.metadata.name === "projects")).toBeUndefined();

    const appprojects = find("platform/argocd/projects.yaml", "AppProject", "appprojects");
    expect(appprojects.spec.sourceRepos).toEqual([repoURL]);
    expect(appprojects.spec.destinations).toEqual([{ server: "https://kubernetes.default.svc", namespace: "argocd" }]);
    expect(appprojects.spec.clusterResourceWhitelist ?? []).toEqual([]);
    expect(appprojects.spec.namespaceResourceWhitelist).toEqual([{ group: "argoproj.io", kind: "AppProject" }]);
  });

  it("DR-6, NFR-23, NFR-26 charts/appproject scopes each project to its own namespace and -build namespace", () => {
    const out = renderAppProject("kibotos-blog");
    expect(out.status, out.stderr).toBe(0);
    const rendered = parseAllDocuments(out.stdout)
      .map((d) => d.toJS() as Doc)
      .filter((d) => d !== null);
    expect(rendered).toHaveLength(1);
    const [proj] = rendered;
    expect(proj.kind).toBe("AppProject");
    expect(proj.metadata).toEqual({ name: "project-kibotos-blog", namespace: "argocd" });
    expect(proj.spec.sourceRepos).toEqual([repoURL]);
    expect(proj.spec.destinations).toEqual([
      { server: "https://kubernetes.default.svc", namespace: "kibotos-blog" },
      { server: "https://kubernetes.default.svc", namespace: "kibotos-blog-build" },
    ]);
    expect(proj.spec.clusterResourceWhitelist).toEqual([{ group: "", kind: "Namespace" }]);
    const denied = proj.spec.namespaceResourceBlacklist.map((r: any) => `${r.group}/${r.kind}`);
    expect(denied).toEqual(expect.arrayContaining(["rbac.authorization.k8s.io/Role", "rbac.authorization.k8s.io/RoleBinding"]));

    const projectDirs = readdirSync(join(repoRoot, "projects"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    expect(projectDirs.length).toBeGreaterThan(0);
    for (const dir of projectDirs) {
      const res = renderAppProject(dir);
      expect(res.status, `${dir}: ${res.stderr}`).toBe(0);
    }
  });

  it("DR-6, NFR-26 charts/appproject rejects platform namespaces, -build names and invalid names", () => {
    const schema = JSON.parse(readRepoFile("charts/appproject/values.schema.json"));
    const forbidden: string[] = schema.properties.name.not.anyOf.find((c: any) => Array.isArray(c.enum))?.enum ?? [];
    const platformDirs = readdirSync(join(repoRoot, "platform"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    for (const ns of new Set([...expectedPlatformNamespaces, ...platformDirs])) {
      expect(forbidden, `charts/appproject schema missing platform namespace ${ns}`).toContain(ns);
    }
    for (const bad of ["argocd", "monitoring", "kibotos-blog-build", "-build", "UPPER", "a".repeat(56)]) {
      const res = renderAppProject(bad);
      expect(res.status, `bad name ${bad} must be rejected`).not.toBe(0);
      expect(res.stderr, `bad name ${bad} schema error`).toMatch(/schema/i);
    }
  });

  it("NFR-21, NFR-26 namespace-pod-security policy runs at wave -1 and covers every platform namespace", () => {
    const policy = find("platform/argocd/namespace-pod-security.yaml", "ValidatingAdmissionPolicy", "namespace-pod-security");
    const binding = find(
      "platform/argocd/namespace-pod-security.yaml",
      "ValidatingAdmissionPolicyBinding",
      "namespace-pod-security",
    );
    expect(policy.metadata.annotations?.["argocd.argoproj.io/sync-wave"]).toBe("-1");
    expect(binding.metadata.annotations?.["argocd.argoproj.io/sync-wave"]).toBe("-1");
    expect(policy.spec.failurePolicy).toBe("Fail");
    expect(policy.spec.matchConstraints.resourceRules).toEqual([
      { apiGroups: [""], apiVersions: ["v1"], operations: ["CREATE", "UPDATE"], resources: ["namespaces"] },
    ]);
    expect(binding.spec.policyName).toBe("namespace-pod-security");
    expect(binding.spec.validationActions).toEqual(["Deny"]);

    const isPlatformExpr: string = policy.spec.variables.find((v: any) => v.name === "isPlatform")?.expression ?? "";
    const platformDirs = readdirSync(join(repoRoot, "platform"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    for (const ns of new Set([...expectedPlatformNamespaces, ...platformDirs])) {
      expect(isPlatformExpr, `isPlatform missing ${ns}`).toContain(`"${ns}"`);
    }
  });
});
