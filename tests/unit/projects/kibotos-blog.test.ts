import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readRepoFile, repoRoot } from "../bootstrap/helpers";

// Blog workload (kibotos-blog SDD 4.9.8). The files stay out of the Application until an image tag exists.
const base = "projects/kibotos-blog";

const doc = (path: string): any => parse(readRepoFile(path));

describe("projects/kibotos-blog workload", () => {
  it("NFR-7 FR-32 the blog workload rolls two replicas without dropping requests", () => {
    const deployment = doc(`${base}/manifests/deployment.yaml`);
    expect(deployment.kind).toBe("Deployment");
    expect(deployment.metadata).toMatchObject({ name: "blog", namespace: "kibotos-blog" });
    expect(deployment.spec.replicas).toBe(2);
    expect(deployment.spec.strategy).toEqual({
      type: "RollingUpdate",
      rollingUpdate: { maxUnavailable: 0, maxSurge: 1 },
    });

    const pod = deployment.spec.template.spec;
    expect(pod.terminationGracePeriodSeconds).toBe(30);
    expect(pod.topologySpreadConstraints).toEqual([
      {
        maxSkew: 1,
        topologyKey: "kubernetes.io/hostname",
        whenUnsatisfiable: "ScheduleAnyway",
        labelSelector: { matchLabels: { app: "blog" } },
      },
    ]);

    expect(pod.containers).toHaveLength(1);
    const [container] = pod.containers;
    expect(container.name).toBe("blog");
    expect(container.ports).toEqual([{ containerPort: 3000 }]);
    expect(container.readinessProbe).toEqual({
      httpGet: { path: "/kr/", port: 3000 },
      periodSeconds: 5,
      timeoutSeconds: 2,
      failureThreshold: 2,
    });
    expect(container.livenessProbe).toEqual({
      httpGet: { path: "/healthz.txt", port: 3000 },
      periodSeconds: 20,
      failureThreshold: 3,
    });
    expect(container.resources).toEqual({
      requests: { cpu: "100m", memory: "256Mi" },
      limits: { memory: "512Mi" },
    });
    expect(container.lifecycle.preStop).toEqual({ exec: { command: ["sleep", "5"] } });

    const pdb = doc(`${base}/manifests/pdb.yaml`);
    expect(pdb.kind).toBe("PodDisruptionBudget");
    expect(pdb.metadata).toMatchObject({ name: "blog", namespace: "kibotos-blog" });
    expect(pdb.spec).toEqual({ maxUnavailable: 1, selector: { matchLabels: { app: "blog" } } });

    const service = doc(`${base}/manifests/service.yaml`);
    expect(service.kind).toBe("Service");
    expect(service.metadata).toMatchObject({ name: "blog", namespace: "kibotos-blog" });
    expect(service.spec.selector).toEqual({ app: "blog" });
    expect(service.spec.ports).toEqual([{ port: 80, targetPort: 3000 }]);
    expect(service.spec.type).toBeUndefined();
  });

  it("NFR-20 NFR-22 the blog pod stays restricted with a read-only root filesystem", () => {
    const pod = doc(`${base}/manifests/deployment.yaml`).spec.template.spec;
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(pod.securityContext).toEqual({
      runAsNonRoot: true,
      runAsUser: 1000,
      runAsGroup: 1000,
      seccompProfile: { type: "RuntimeDefault" },
    });
    expect(pod.hostNetwork).toBeUndefined();
    expect(pod.hostPID).toBeUndefined();
    expect(pod.hostIPC).toBeUndefined();
    expect(pod.nodeName).toBeUndefined();

    const [container] = pod.containers;
    expect(container.securityContext).toEqual({
      allowPrivilegeEscalation: false,
      readOnlyRootFilesystem: true,
      capabilities: { drop: ["ALL"] },
    });
    expect(container.volumeMounts).toEqual([{ name: "next-cache", mountPath: "/app/.next/cache" }]);
    expect(pod.volumes).toEqual([{ name: "next-cache", emptyDir: {} }]);
    expect(container.env).toBeUndefined();
    expect(container.envFrom).toBeUndefined();
  });

  it("FR-35 the blog workload is applied with the image tag and the encrypted route", () => {
    const kustomization = doc(`${base}/manifests/kustomization.yaml`);
    expect(kustomization.resources).toEqual([
      "deployment.yaml",
      "service.yaml",
      "pdb.yaml",
      "build/blog-build-env.yaml",
      "build/blog-build-poll.yaml",
      "build/blog-build.yaml",
      "build/pvc.yaml",
    ]);
    expect(kustomization.generators).toEqual(["ksops.yaml"]);
    expect(kustomization.images).toHaveLength(1);
    expect(kustomization.images[0].name).toBe("ghcr.io/seren-wib/kibotos-blog");
    expect(kustomization.images[0].newTag).toMatch(/^[0-9a-f]{7}-[0-9a-f]{7}$/);

    const generator = doc(`${base}/manifests/ksops.yaml`);
    expect(generator.kind).toBe("ksops");
    expect(generator.files).toEqual(["../route-hostnames.sops.yaml", "build/ghcr-push.sops.yaml"]);

    const names = readdirSync(join(repoRoot, base, "manifests")).sort();
    expect(names).toEqual(
      expect.arrayContaining(["deployment.yaml", "ksops.yaml", "kustomization.yaml", "pdb.yaml", "service.yaml"]),
    );

    const deployment = readRepoFile(`${base}/manifests/deployment.yaml`);
    const [container] = doc(`${base}/manifests/deployment.yaml`).spec.template.spec.containers;
    expect(container.image).toBe("ghcr.io/seren-wib/kibotos-blog");
    expect(container.image).not.toContain(":");
    expect(deployment).not.toMatch(/:latest\b/);
    expect(deployment).not.toMatch(/example\/blog|example\.invalid|kibotos-blog:ci/);
    expect(deployment).not.toMatch(/GA_MEASUREMENT/);

    const values = doc(`${base}/values.yaml`);
    expect(values.namespace).toBe("kibotos-blog");
    expect(values.route).toEqual({
      service: "blog",
      port: 80,
      hostnamesFile: "route-hostnames.sops.yaml",
      accessLog: false,
      l7Flow: false,
    });
    const route = doc(`${base}/${values.route.hostnamesFile}`);
    expect(route.kind).toBe("HTTPRoute");
    expect(route.metadata.namespace).toBe(values.namespace);
    expect(route.spec.parentRefs).toEqual([{ name: "edge", namespace: "gateway" }]);
    expect(route.spec.rules).toEqual([{ backendRefs: [{ name: "blog", port: 80 }] }]);
    expect(route.spec.hostnames).toHaveLength(2);
    for (const hostname of route.spec.hostnames) {
      expect(hostname).toMatch(/^ENC\[/);
    }
    expect(route.sops).toBeDefined();
    expect(values.uptimeCheck).toEqual({ path: "/healthz.txt" });
    expect(values.image).toBeUndefined();
    expect(values.backup).toBeUndefined();
  });
});
