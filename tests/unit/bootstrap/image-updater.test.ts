import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "./helpers";

const app = () =>
  parseAllDocuments(readRepoFile("platform/argocd/image-updater.yaml"))
    .map((d) => d.toJS())
    .find((d) => d.kind === "Application" && d.metadata.name === "argocd-image-updater");
const values = () => parse(readRepoFile("platform/argocd/image-updater/values.yaml"));

describe("Argo CD Image Updater", () => {
  it("FR-31 Image Updater runs next to Argo CD from a pinned chart", () => {
    const a = app();
    expect(a, "Application argocd-image-updater").toBeDefined();
    expect(a.spec.project).toBe("platform");
    expect(a.spec.destination.namespace).toBe("argocd");
    const chart = a.spec.sources.find((s: any) => s.chart === "argocd-image-updater");
    expect(chart.repoURL).toBe("https://argoproj.github.io/argo-helm");
    expect(chart.targetRevision).toMatch(/^\d+\.\d+\.\d+$/);
    expect(chart.helm.valueFiles).toEqual(["$values/platform/argocd/image-updater/values.yaml"]);
    expect(a.spec.syncPolicy.syncOptions).toContain("SkipDryRunOnMissingResource=true");
  });

  it("FR-31 Image Updater reads tags from GHCR every two minutes and commits as itself", () => {
    const v = values();
    const ghcr = v.config.registries.find((r: any) => r.prefix === "ghcr.io");
    expect(ghcr.api_url).toBe("https://ghcr.io");
    const interval = (v.extraArgs ?? []).find((arg: string) => arg.startsWith("--interval"));
    expect(interval ?? "--interval=2m").toBe("--interval=2m");
    expect(v.config["git.user"]).toBe("argocd-image-updater");
    expect(v.config["git.email"]).toMatch(/@users\.noreply\.github\.com$/);
  });

  it("FR-31 Image Updater syncs the SOPS-encrypted write-back deploy key Secret via KSOPS", () => {
    const a = app();
    const kustomizeSource = a.spec.sources.find(
      (s: any) => s.path === "platform/argocd/image-updater",
    );
    expect(kustomizeSource, "KSOPS source for platform/argocd/image-updater").toBeDefined();
    expect(kustomizeSource.repoURL).toBe("https://github.com/seren-wib/seren-infra");

    const kustomization = parse(readRepoFile("platform/argocd/image-updater/kustomization.yaml"));
    expect(kustomization.namespace).toBe("argocd");
    expect(kustomization.generators).toContain("ksops.yaml");

    const ksops = parse(readRepoFile("platform/argocd/image-updater/ksops.yaml"));
    expect(ksops.kind).toBe("ksops");
    expect(ksops.files).toContain("git.sops.yaml");

    const secret = parse(readRepoFile("platform/argocd/image-updater/git.sops.yaml"));
    expect(secret.kind).toBe("Secret");
    expect(secret.metadata.name).toBe("argocd-image-updater-git");
    expect(secret.metadata.namespace).toBe("argocd");
    expect(secret.stringData.sshPrivateKey).toMatch(/^ENC\[AES256_GCM,/);
    expect(secret.sops).toBeDefined();
  });

  it("FR-31 FR-34 Image Updater kustomization includes the kibotos-blog ImageUpdater CR", () => {
    const kustomization = parse(readRepoFile("platform/argocd/image-updater/kustomization.yaml"));
    expect(kustomization.resources).toContain("kibotos-blog.yaml");

    const cr = parse(readRepoFile("platform/argocd/image-updater/kibotos-blog.yaml"));
    expect(cr.kind).toBe("ImageUpdater");
    expect(cr.metadata).toMatchObject({ name: "kibotos-blog", namespace: "argocd" });
    expect(cr.spec.writeBackConfig.method).toBe("git:secret:argocd/argocd-image-updater-git");
    // The kibotos-blog Application has two sources and a bare "kustomization" resolves
    // against the first one (charts/project). A leading "/" is the repository root.
    const target = cr.spec.writeBackConfig.gitConfig.writeBackTarget as string;
    expect(target).toBe("kustomization:/projects/kibotos-blog/manifests");
    const images = parse(readRepoFile(`${target.slice("kustomization:/".length)}/kustomization.yaml`)).images;
    expect(images.map((i: { name: string }) => i.name)).toContain(
      cr.spec.applicationRefs[0].images[0].manifestTargets.kustomize.name,
    );
  });
});
