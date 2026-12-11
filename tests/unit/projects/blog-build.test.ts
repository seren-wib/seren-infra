// The blog build manifests are listed from the project kustomization, so Argo CD applies
// blog-build-poll (NFR-26, DR-7, DR-8).
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile, repoRoot } from "../bootstrap/helpers";

const BUILD = "projects/kibotos-blog/manifests/build";
// kibotos-blog deploy/tools.Dockerfile plus /opt/kibotos-blog/deploy/build, loaded on the
// content node. The build that produced bea1cfc-6387da4 ran this image.
const TOOLS_IMAGE = "docker.io/library/kibotos-blog-tools:stage2";
// Spike 3.4 ran this tag and did not record a digest.
const BUILDKIT_IMAGE = "moby/buildkit:v0.35.1-rootless";
// Blog SDD 10.2. No tag: push.sh appends it. latest-build is a second tag on this name.
const IMAGE = "ghcr.io/seren-wib/kibotos-blog";

type Doc = { apiVersion?: string; kind?: string; metadata?: { name?: string; namespace?: string }; spec?: any; data?: Record<string, string> };

function docs(path: string): Doc[] {
  return parseAllDocuments(readRepoFile(path))
    .map((d) => d.toJS() as Doc)
    .filter((d) => d && d.kind);
}

function files(): string[] {
  // *.sops.yaml in this folder is stored beside the manifests and is not an applied resource.
  return readdirSync(join(repoRoot, BUILD))
    .filter((name) => name.endsWith(".yaml") && !name.endsWith(".sops.yaml"))
    .sort();
}

function allDocs(): Doc[] {
  return files().flatMap((name) => docs(`${BUILD}/${name}`));
}

function cron(name: string): Doc {
  const found = allDocs().find((d) => d.kind === "CronJob" && d.metadata?.name === name);
  expect(found, name).toBeDefined();
  return found!;
}

function pod(job: Doc) {
  return job.spec.jobTemplate.spec.template.spec;
}

function containers(job: Doc) {
  const spec = pod(job);
  return [...(spec.initContainers ?? []), ...(spec.containers ?? [])];
}

function named(job: Doc, name: string) {
  const container = containers(job).find((c) => c.name === name);
  expect(container, name).toBeDefined();
  return container;
}

function text(container: { command?: string[]; args?: string[] }): string {
  return [...(container.command ?? []), ...(container.args ?? [])].join("\n");
}

function mem(value: string): number {
  const match = /^(\d+)(Mi|Gi)$/.exec(value);
  expect(match, value).not.toBeNull();
  return match![2] === "Gi" ? Number(match![1]) * 1024 : Number(match![1]);
}

function cpu(value: string): number {
  return value.endsWith("m") ? Number(value.slice(0, -1)) : Number(value) * 1000;
}

describe("projects/kibotos-blog build manifests", () => {
  it("NFR-26 DR-7 DR-8 blog-build is a suspended template and blog-build-poll runs that same job every 5 minutes", () => {
    expect(files()).toEqual(["blog-build-env.yaml", "blog-build-poll.yaml", "blog-build.yaml", "pvc.yaml"]);
    const raw = files().map((name) => readRepoFile(`${BUILD}/${name}`)).join("\n");
    expect(raw).not.toContain("kubectl");
    expect(raw).toContain("OG_CACHE_DIR/.build.lock");
    expect(raw).toContain("STATE_DIR/lock-acquired");
    expect(raw).not.toContain("ghcr.io/example");
    expect(raw).not.toContain("example.invalid");
    expect(raw).not.toContain("kibotos-blog:ci");
    expect(raw).not.toContain(`${IMAGE}:`);
    expect(raw).not.toContain("NEXT_PUBLIC_GA_MEASUREMENT_ID");

    const build = cron("blog-build");
    const poll = cron("blog-build-poll");
    for (const job of [build, poll]) {
      expect(job.metadata?.namespace).toBe("kibotos-blog-build");
      expect(job.spec.concurrencyPolicy).toBe("Forbid");
      expect(job.spec.jobTemplate.spec.backoffLimit).toBe(job === poll ? 2 : 0);
      expect(job.spec.jobTemplate.spec.ttlSecondsAfterFinished).toBe(604800);
      // A 5-minute poll over 7 days, so the history limit does not delete failed Job logs before the ttl.
      expect(job.spec.failedJobsHistoryLimit).toBe(2016);
    }
    // 2016 succeeded poll Jobs kept about 2000 Pods, which OOMKilled the Velero backup and
    // grew kube-apiserver memory (#125). Succeeded polls are mostly skips, so keep only 3.
    expect(poll.spec.successfulJobsHistoryLimit).toBe(3);
    expect(build.spec.successfulJobsHistoryLimit).toBe(2016);
    expect(build.spec.suspend).toBe(true);
    expect(build.spec.schedule).toBe("0 0 31 2 *");
    expect(poll.spec.suspend).not.toBe(true);
    expect(poll.spec.schedule).toBe("*/5 * * * *");

    const spec = pod(build);
    expect(spec.restartPolicy).toBe("Never");
    expect(spec.automountServiceAccountToken).toBe(false);
    expect(spec.nodeSelector).toEqual({ content: "kibotos-blog" });
    expect(spec.nodeName).toBeUndefined();
    expect(spec.serviceAccountName).toBeUndefined();
    expect(spec.securityContext.runAsNonRoot).toBe(true);
    expect(spec.securityContext.runAsUser).toBe(1000);
    expect(spec.securityContext.seccompProfile).toEqual({ type: "RuntimeDefault" });
    expect(spec.securityContext.appArmorProfile).toBeUndefined();
    expect(spec.hostNetwork).not.toBe(true);
    expect(spec.hostPID).not.toBe(true);
    expect(spec.hostIPC).not.toBe(true);
    expect(spec.volumes.map((v: { name: string }) => v.name)).toEqual(["work", "tmp", "home", "content", "og-cache", "ghcr"]);
    expect(spec.volumes.find((v: { name: string }) => v.name === "content").persistentVolumeClaim).toEqual({
      claimName: "blog-content",
      readOnly: true,
    });
    expect(spec.volumes.find((v: { name: string }) => v.name === "og-cache").persistentVolumeClaim).toEqual({
      claimName: "blog-og-cache",
    });
    expect(spec.volumes.find((v: { name: string }) => v.name === "ghcr").secret).toMatchObject({
      secretName: "ghcr-push",
      items: [{ key: ".dockerconfigjson", path: "config.json" }],
    });
    expect(spec.volumes.some((v: { hostPath?: unknown }) => v.hostPath)).toBe(false);

    expect(spec.initContainers.map((c: { name: string }) => c.name)).toEqual(["hold-lock", "fetch", "build", "image"]);
    expect(spec.initContainers[0].restartPolicy).toBe("Always");
    expect(spec.containers.map((c: { name: string }) => c.name)).toEqual(["push"]);

    const hold = named(build, "hold-lock");
    const fetch = named(build, "fetch");
    const step = named(build, "build");
    const image = named(build, "image");
    const push = named(build, "push");

    expect(hold.env).toEqual([{ name: "OG_CACHE_DIR", value: "/og-cache" }]);
    expect(text(hold)).toContain("STATE_DIR=/work");
    expect(text(hold)).toContain("/opt/kibotos-blog/deploy/build/hold-lock.sh");
    expect(fetch.env).toEqual([
      { name: "CONTENT_DIR", value: "/content" },
      { name: "OG_CACHE_DIR", value: "/og-cache" },
      { name: "IMAGE", value: IMAGE },
    ]);
    expect(text(fetch)).toContain("BUILD_LOCK=wait");
    expect(text(fetch)).toContain("/opt/kibotos-blog/deploy/build/fetch.sh");
    expect(step.env).toEqual([
      { name: "CONTENT_DIR", value: "/content" },
      { name: "OG_CACHE_DIR", value: "/og-cache" },
      { name: "IMAGE", value: IMAGE },
    ]);
    expect(step.envFrom).toEqual([{ configMapRef: { name: "blog-build-env" } }]);
    expect(text(step)).toContain("/work/repo/deploy/build/build.sh");
    // image.sh needs bash and node; the rootless BuildKit image has neither. The static
    // merge runs in the build step, with the two previous images' static folders.
    expect(text(step)).toContain("/work/repo/deploy/build/merge-static.mjs");
    expect(text(step)).toContain("prev-1");
    expect(text(step)).toContain("prev-2");
    expect(text(image)).toContain("--oci-worker-no-process-sandbox");
    expect(text(image)).not.toContain("/work/repo/deploy/build/image.sh");
    expect(text(image)).not.toContain("node ");
    expect(text(image)).toContain('if [ -f "$STATE_DIR/skip" ]');
    expect(text(image)).toContain("buildctl build");
    // push.sh runs crane push on the tar, which reads a docker tarball.
    expect(text(image)).toContain("type=docker,dest=");
    for (const label of ["code-sha", "content-hash", "prev"]) {
      expect(text(image)).toContain(`label:org.kibotos.${label}=`);
    }
    expect(push.env).toEqual([{ name: "IMAGE", value: IMAGE }]);
    expect(text(push)).toContain("/work/repo/deploy/build/push.sh");
    expect(text(push)).toContain("HOME=/home/user");
    expect(hold.env.map((e: { name: string }) => e.name)).not.toContain("IMAGE");

    for (const container of [hold, fetch, step, push]) {
      expect(container.image).toBe(TOOLS_IMAGE);
      expect(container.securityContext).toMatchObject({
        allowPrivilegeEscalation: false,
        readOnlyRootFilesystem: true,
        capabilities: { drop: ["ALL"] },
      });
      expect(container.securityContext.capabilities.add).toBeUndefined();
      expect(container.securityContext.privileged).not.toBe(true);
    }
    expect(image.image).toBe(BUILDKIT_IMAGE);
    expect(image.image).not.toContain("sha256:");
    expect(image.securityContext).toEqual({
      allowPrivilegeEscalation: true,
      seccompProfile: { type: "Unconfined" },
      appArmorProfile: { type: "Localhost", localhostProfile: "rootlesskit" },
      capabilities: { drop: ["ALL"], add: ["SETUID", "SETGID"] },
    });
    expect(image.env).toBeUndefined();
    expect(image.envFrom).toBeUndefined();

    const mounts = (container: { volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[] }) =>
      container.volumeMounts.map((m) => `${m.name}:${m.mountPath}:${m.readOnly === true}`);
    expect(mounts(hold)).toEqual(["work:/work:false", "og-cache:/og-cache:false", "tmp:/tmp:false"]);
    expect(mounts(fetch)).toEqual([
      "work:/work:false",
      "content:/content:true",
      "og-cache:/og-cache:false",
      "tmp:/tmp:false",
    ]);
    expect(mounts(step)).toEqual(mounts(fetch));
    expect(mounts(image)).toEqual(["work:/work:false"]);
    expect(mounts(push)).toEqual([
      "work:/work:false",
      "tmp:/tmp:false",
      "home:/home/user:false",
      "ghcr:/home/user/.docker:true",
    ]);

    const secretMounts = containers(build).filter((container) =>
      (container.volumeMounts ?? []).some((m: { name: string }) => m.name === "ghcr"),
    );
    expect(secretMounts.map((c) => c.name)).toEqual(["push"]);

    // Same pod, plus the one env the poll uses to skip an unchanged code sha.
    const pollFetch = named(poll, "fetch");
    expect(pollFetch.env).toEqual([
      { name: "CONTENT_DIR", value: "/content" },
      { name: "OG_CACHE_DIR", value: "/og-cache" },
      { name: "IMAGE", value: IMAGE },
      { name: "BUILD_ONLY_IF_CODE_CHANGED", value: "1" },
    ]);
    const pollSpec = structuredClone(pod(poll));
    pollSpec.initContainers.find((c: { name: string }) => c.name === "fetch").env = fetch.env;
    expect(pollSpec).toEqual(spec);
    expect(JSON.stringify(pod(build))).not.toContain("BUILD_ONLY_IF_CODE_CHANGED");

    for (const container of containers(build)) {
      expect(container.resources.requests.cpu).toBeTruthy();
      expect(container.resources.requests.memory).toBeTruthy();
      expect(container.resources.limits.memory).toBeTruthy();
      expect(container.resources.limits.cpu).toBeUndefined();
    }
    const quota = parse(readRepoFile("projects/kibotos-blog/values.yaml")).build.quota;
    const inits = spec.initContainers.filter((c: { restartPolicy?: string }) => c.restartPolicy !== "Always");
    const live = [...spec.containers, ...spec.initContainers.filter((c: { restartPolicy?: string }) => c.restartPolicy === "Always")];
    const request = (key: "cpu" | "memory", parseValue: (v: string) => number) => {
      const sum = (list: { resources: { requests: Record<string, string> } }[]) =>
        list.reduce((total, c) => total + parseValue(c.resources.requests[key]), 0);
      const peak = Math.max(sum(live), ...inits.map((c: { resources: { requests: Record<string, string> } }) => parseValue(c.resources.requests[key])));
      return peak;
    };
    // A manual job can overlap the poll. Both have to fit the build namespace quota.
    expect(request("cpu", cpu) * 2).toBeLessThanOrEqual(cpu(String(quota["requests.cpu"])));
    expect(request("memory", mem) * 2).toBeLessThanOrEqual(mem(String(quota["requests.memory"])));
  });

  it("DR-7 DR-8 the content claim binds the static volume read only and the og cache is a local-path claim", () => {
    const claims = docs(`${BUILD}/pvc.yaml`);
    expect(claims.map((d) => d.metadata?.name)).toEqual(["blog-content", "blog-og-cache"]);
    const content = claims[0];
    const cache = claims[1];
    expect(content.metadata?.namespace).toBe("kibotos-blog-build");
    expect(content.spec.accessModes).toEqual(["ReadOnlyMany"]);
    expect(content.spec.storageClassName).toBe("");
    expect(content.spec.volumeName).toBe("kibotos-blog-content");
    expect(mem(content.spec.resources.requests.storage)).toBeLessThanOrEqual(mem("20Gi"));
    expect(cache.metadata?.namespace).toBe("kibotos-blog-build");
    expect(cache.spec).toMatchObject({
      accessModes: ["ReadWriteOnce"],
      storageClassName: "local-path",
      resources: { requests: { storage: "1Gi" } },
    });
  });

  it("NFR-26 blog-build-env lists key names only and the build folder adds no Role or plain Secret", () => {
    const [config] = docs(`${BUILD}/blog-build-env.yaml`);
    expect(config.kind).toBe("ConfigMap");
    expect(config.metadata).toMatchObject({ name: "blog-build-env", namespace: "kibotos-blog-build" });
    expect(config.data).toEqual({
      SITE_URL: "",
      NEXT_PUBLIC_CF_BEACON_TOKEN: "",
      NEXT_PUBLIC_ADSENSE_CLIENT: "",
      NEXT_PUBLIC_ADSENSE_SLOT_END: "",
    });
    expect(Object.values(config.data).every((value) => value === "")).toBe(true);

    const kinds = allDocs().map((d) => d.kind);
    expect(kinds).not.toContain("Secret");
    expect(kinds).not.toContain("Role");
    expect(kinds).not.toContain("RoleBinding");
    expect(kinds).not.toContain("ServiceAccount");
    expect(kinds).not.toContain("ImageUpdater");

    const kustomization = parse(readRepoFile("projects/kibotos-blog/manifests/kustomization.yaml"));
    // SDD 4.2 isolation: the same Application applies manifests/build/.
    expect(kustomization.resources).toEqual(expect.arrayContaining(files().map((name) => `build/${name}`)));
  });
});
