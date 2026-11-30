import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

const jobPath = "projects/kibotos-blog/manifests/blog-cache-purge.yaml";
const kustomizationPath = "projects/kibotos-blog/manifests/kustomization.yaml";

describe("projects/kibotos-blog cache purge", () => {
  it("NFR-20 NFR-22 the cache purge Job is a restricted PostSync hook and stays out of the kustomization", () => {
    const text = readRepoFile(jobPath);
    const docs = parseAllDocuments(text).map((doc) => doc.toJS());
    expect(docs).toHaveLength(1);
    const [job] = docs;
    expect(job.kind).toBe("Job");
    expect(job.metadata).toMatchObject({
      name: "blog-cache-purge",
      namespace: "kibotos-blog",
      annotations: {
        "argocd.argoproj.io/hook": "PostSync",
        "argocd.argoproj.io/hook-delete-policy": "BeforeHookCreation",
      },
    });

    expect(job.spec.backoffLimit).toBe(0);
    const pod = job.spec.template.spec;
    expect(pod.restartPolicy).toBe("Never");
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(pod.securityContext).toMatchObject({
      runAsNonRoot: true,
      seccompProfile: { type: "RuntimeDefault" },
    });
    expect(pod.hostNetwork).toBeUndefined();
    expect(pod.hostPID).toBeUndefined();
    expect(pod.hostIPC).toBeUndefined();

    expect(pod.containers).toHaveLength(1);
    const [container] = pod.containers;
    expect(container.name).toBe("purge");
    expect(container.command).toEqual(["node", "deploy/purge-and-warm.mjs"]);
    expect(container.securityContext).toMatchObject({
      allowPrivilegeEscalation: false,
      capabilities: { drop: ["ALL"] },
    });
    expect(container.resources.requests.cpu).toBeTruthy();
    expect(container.resources.requests.memory).toBeTruthy();
    // Blog package from kibotos-blog SDD 10.2. No tag, so this must stay out of the kustomization.
    expect(container.image).toBe("ghcr.io/seren-wib/kibotos-blog");
    expect(container.image).not.toMatch(/:|latest/);

    const env = Object.fromEntries(container.env.map((item: { name: string }) => [item.name, item]));
    expect(Object.keys(env).sort()).toEqual([
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_ZONE_ID",
      "SITE_URL",
      "WARM_ORIGIN",
    ]);
    expect(env.CLOUDFLARE_API_TOKEN.valueFrom.secretKeyRef).toEqual({
      name: "cloudflare-purge",
      key: "token",
    });
    for (const key of ["CLOUDFLARE_ZONE_ID", "SITE_URL", "WARM_ORIGIN"]) {
      expect(env[key].valueFrom.configMapKeyRef.name).toBe("blog-purge-env");
      expect(env[key].valueFrom.configMapKeyRef.key).toBe(key);
      expect(env[key].value).toBeUndefined();
    }
    expect(env.WARM_ORIGIN.valueFrom.configMapKeyRef.optional).toBe(true);
    expect(env.CLOUDFLARE_ZONE_ID.valueFrom.configMapKeyRef.optional).toBeUndefined();
    expect(env.SITE_URL.valueFrom.configMapKeyRef.optional).toBeUndefined();

    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/:latest/);
    expect(text).not.toMatch(/ghcr\.io\/example\/blog/);
    expect(text).not.toMatch(/example\.invalid\/kibotos-blog/);
    expect(text).not.toMatch(/\bapi\.cloudflare\.com\b/);
    expect(text).not.toMatch(/\bkibotos\.dev\b/);
    expect(text).not.toMatch(/\begressTo\b/);
    expect(text).not.toMatch(/\btoFQDNs\b/);
    expect(text).not.toMatch(/\d{1,3}(\.\d{1,3}){3}/);

    const kustomization = parse(readRepoFile(kustomizationPath));
    expect(kustomization.resources ?? []).not.toContain("blog-cache-purge.yaml");
    expect(JSON.stringify(kustomization.generators ?? [])).not.toContain("blog-cache-purge");
  });
});
