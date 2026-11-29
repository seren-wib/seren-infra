import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "./helpers";

type Doc = { kind: string; metadata: { name: string }; spec: any };

const docs = (path: string): Doc[] => parseAllDocuments(readRepoFile(path)).map((d) => d.toJS() as Doc);
const find = (path: string, kind: string, name: string) => {
  const doc = docs(path).find((d) => d.kind === kind && d.metadata.name === name);
  expect(doc, `${kind}/${name} in ${path}`).toBeDefined();
  return doc!;
};
const values = () => parse(readRepoFile("bootstrap/argocd/values.yaml"));
const repoURL = "https://github.com/seren-wib/seren-infra";

describe("Argo CD setup", () => {
  it("FR-27 the projects ApplicationSet makes one Application per projects folder", () => {
    const set = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(set.spec.goTemplate).toBe(true);
    const git = set.spec.generators[0].git;
    expect(git.repoURL).toBe(repoURL);
    expect(git.revision).toBe("main");
    expect(git.directories).toEqual([{ path: "projects/*" }]);

    const app = set.spec.template;
    expect(app.metadata.name).toBe("{{ .path.basename }}");
    expect(app.spec.project).toBe("projects");
    expect(app.spec.destination).toEqual({ server: "https://kubernetes.default.svc", namespace: "{{ .path.basename }}" });
    const [chart, manifests] = app.spec.sources;
    expect(chart.path).toBe("charts/project");
    expect(chart.helm.valueFiles).toEqual(["../../projects/{{ .path.basename }}/values.yaml"]);
    expect(manifests.path).toBe("projects/{{ .path.basename }}/manifests");
    for (const source of app.spec.sources) expect(source.repoURL).toBe(repoURL);
  });

  it("FR-28, FR-29 project and platform Applications sync on their own with prune and without self heal", () => {
    for (const name of ["projects", "platform"]) {
      const policy = find("platform/argocd/applicationsets.yaml", "ApplicationSet", name).spec.template.spec.syncPolicy;
      expect(policy.automated, name).toEqual({ prune: true, selfHeal: false });
    }
    const projects = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(projects.spec.template.spec.syncPolicy.syncOptions).toContain("CreateNamespace=false");
  });

  it("FR-27 removing a project folder removes its resources, but removing the ApplicationSets file does not", () => {
    const projects = find("platform/argocd/applicationsets.yaml", "ApplicationSet", "projects");
    expect(projects.spec.template.metadata.finalizers).toEqual(["resources-finalizer.argocd.argoproj.io"]);
    for (const name of ["projects", "platform"]) {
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

  it("NFR-23, DR-6 the projects AppProject allows only Namespace at cluster scope and no RBAC kinds", () => {
    const project = find("platform/argocd/projects.yaml", "AppProject", "projects");
    expect(project.spec.sourceRepos).toEqual([repoURL]);
    expect(project.spec.clusterResourceWhitelist).toEqual([{ group: "", kind: "Namespace" }]);
    const denied = project.spec.namespaceResourceBlacklist.map((r: any) => `${r.group}/${r.kind}`);
    expect(denied).toEqual(expect.arrayContaining(["rbac.authorization.k8s.io/Role", "rbac.authorization.k8s.io/RoleBinding"]));
    const namespaces = project.spec.destinations.map((d: any) => d.namespace);
    for (const platform of ["!argocd", "!kube-system", "!kube-public", "!kube-node-lease", "!default"]) {
      expect(namespaces).toContain(platform);
    }
  });
});
