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
});
