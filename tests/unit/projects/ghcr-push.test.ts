// The GHCR push credential is a SOPS Secret stored beside the build manifests (SDD 10, DR-3).
// The KSOPS generator decrypts it, so Argo CD applies it with the build manifests.
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readRepoFile, repoRoot } from "../bootstrap/helpers";

const secretPath = "projects/kibotos-blog/manifests/build/ghcr-push.sops.yaml";
const kustomizationPath = "projects/kibotos-blog/manifests/kustomization.yaml";

function kustomizationFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...kustomizationFiles(path));
    else if (name === "kustomization.yaml" || name === "kustomization.yml") found.push(path);
  }
  return found.sort();
}

describe("projects/kibotos-blog ghcr push secret", () => {
  it("DR-3 the ghcr push secret is an encrypted SOPS Secret that only the KSOPS generator reads", () => {
    const text = readRepoFile(secretPath);
    const doc = parse(text) as {
      apiVersion?: string;
      kind?: string;
      type?: string;
      metadata?: { name?: string; namespace?: string };
      stringData?: Record<string, string>;
      sops?: unknown;
    };

    expect(doc.apiVersion).toBe("v1");
    expect(doc.kind).toBe("Secret");
    expect(doc.metadata).toMatchObject({ name: "ghcr-push", namespace: "kibotos-blog-build" });
    expect(doc.type).toBe("kubernetes.io/dockerconfigjson");
    expect(Object.keys(doc.stringData ?? {})).toEqual([".dockerconfigjson"]);
    expect(typeof doc.stringData?.[".dockerconfigjson"]).toBe("string");
    expect(doc.stringData?.[".dockerconfigjson"].startsWith("ENC[")).toBe(true);
    expect(doc.sops != null && typeof doc.sops === "object").toBe(true);
    expect(text.includes("ghp_")).toBe(false);
    expect(text.includes("password")).toBe(false);

    const projectRoot = join(repoRoot, "projects/kibotos-blog");
    const kustomizations = kustomizationFiles(projectRoot).map((path) => relative(repoRoot, path).replaceAll("\\", "/"));
    expect(kustomizations).toEqual([kustomizationPath]);

    const kustomization = parse(readRepoFile(kustomizationPath)) as { resources?: string[]; generators?: string[] };
    // KSOPS decrypts it in the repo server; the encrypted file is never a plain resource.
    expect(kustomization.resources ?? []).not.toContain("build/ghcr-push.sops.yaml");
    expect(kustomization.resources ?? []).not.toContain("ghcr-push.sops.yaml");
    const generator = parse(readRepoFile("projects/kibotos-blog/manifests/ksops.yaml")) as { files?: string[] };
    expect(generator.files ?? []).toContain("build/ghcr-push.sops.yaml");
  });
});
