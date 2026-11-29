import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

const doc = (path: string): any => parse(readRepoFile(`platform/cloudflared/${path}`));

describe("platform/cloudflared", () => {
  it("FR-14 runs two connectors that roll without a gap", () => {
    const { spec } = doc("deployment.yaml");
    expect(spec.replicas).toBe(2);
    expect(spec.strategy.rollingUpdate).toEqual({ maxUnavailable: 0, maxSurge: 1 });
    const pod = spec.template.spec;
    expect(pod.terminationGracePeriodSeconds).toBe(60);
    expect(pod.topologySpreadConstraints[0]).toMatchObject({ maxSkew: 1, topologyKey: "kubernetes.io/hostname" });
    const [container] = pod.containers;
    expect(container.image).toMatch(/^cloudflare\/cloudflared:\d{4}\.\d+\.\d+$/);
    expect(container.args).toContain("--no-autoupdate");
    // quic times out on these nodes; without this each new connector waits for the fallback to http2.
    expect(container.args[container.args.indexOf("--protocol") + 1]).toBe("http2");
    const metrics = container.args[container.args.indexOf("--metrics") + 1];
    expect(container.readinessProbe.httpGet).toEqual({ path: "/ready", port: Number(metrics.split(":").pop()) });
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(container.securityContext).toMatchObject({
      readOnlyRootFilesystem: true,
      allowPrivilegeEscalation: false,
      capabilities: { drop: ["ALL"] },
    });

    const pdb = doc("pdb.yaml");
    expect(pdb.kind).toBe("PodDisruptionBudget");
    expect(pdb.spec.minAvailable).toBe(1);
  });

  it("FR-15 the connector reads its ingress rules from the Secret that KSOPS builds", () => {
    const pod = doc("deployment.yaml").spec.template.spec;
    const [container] = pod.containers;
    const volume = pod.volumes.find((v: any) => v.secret?.secretName === "cloudflared-tunnel");
    expect(volume).toBeDefined();
    expect(container.volumeMounts).toContainEqual({ name: volume.name, mountPath: "/etc/cloudflared", readOnly: true });
    expect(container.args[container.args.indexOf("--config") + 1]).toBe("/etc/cloudflared/config.yaml");

    const kustomization = doc("kustomization.yaml");
    expect(kustomization.resources.sort()).toEqual(["deployment.yaml", "pdb.yaml"]);
    expect(kustomization.generators).toEqual(["ksops.yaml"]);
    expect(doc("ksops.yaml").files).toEqual(["tunnel.sops.yaml"]);
  });

  it("FR-15 FR-20 the tunnel file is a SOPS Secret that rolls the Pods when it changes", () => {
    const secret = doc("tunnel.sops.yaml");
    expect(secret.kind).toBe("Secret");
    expect(secret.metadata.name).toBe("cloudflared-tunnel");
    // kustomize adds a content hash to the name and rewrites the Deployment reference.
    expect(secret.metadata.annotations["kustomize.config.k8s.io/needs-hash"]).toBe("true");
    expect(secret.sops).toBeDefined();
    expect(Object.keys(secret.stringData).sort()).toEqual(["config.yaml", "credentials.json"]);
    for (const value of Object.values(secret.stringData)) expect(value).toMatch(/^ENC\[/);
  });
});
