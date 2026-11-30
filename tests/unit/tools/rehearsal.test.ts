import { describe, expect, it } from "vitest";
import {
  crossSiteManifest,
  runCrossSite,
  type Kubectl,
} from "../../../tools/rehearsal/cross-site.ts";
import { pickCrossSite, readyWorkers, type KubeNode } from "../../../tools/rehearsal/nodes.ts";
import { judgeCut, judgeDrain, preflightNodeLoss, probe } from "../../../tools/rehearsal/probe.ts";

const blobBytes = 10 * 1024 * 1024;

function node(name: string, provider: string, options: { ready?: boolean; controlPlane?: boolean } = {}): KubeNode {
  return {
    metadata: {
      name,
      labels: {
        provider,
        ...(options.controlPlane ? { "node-role.kubernetes.io/control-plane": "" } : {}),
      },
    },
    status: { conditions: [{ type: "Ready", status: options.ready === false ? "False" : "True" }] },
  };
}

const controlPlane = node("cp", "gcp", { controlPlane: true });
const home = node("home", "homelab");
const cloud = node("cloud", "aws");

describe("tools/rehearsal nodes", () => {
  it("FR-13 only ready nodes without the control-plane role count as workers", () => {
    const nodes = [controlPlane, home, node("down", "aws", { ready: false })];
    expect(readyWorkers(nodes).map((n) => n.metadata.name)).toEqual(["home"]);
  });

  it("FR-13 the cross-site check picks a homelab worker and a cloud worker", () => {
    expect(pickCrossSite([controlPlane, home, cloud])).toEqual({ home: "home", cloud: "cloud" });
    expect(pickCrossSite([home, node("g", "gcp")])).toEqual({ home: "home", cloud: "g" });
  });

  it("FR-13 the cross-site check fails without a cloud worker, and the control plane does not count", () => {
    expect(() => pickCrossSite([controlPlane, home])).toThrow("no ready worker with provider gcp or aws");
    expect(() => pickCrossSite([controlPlane, cloud])).toThrow("no ready worker with provider homelab");
  });
});

// A kubectl stand-in. `download` is the output of one curl run inside a test pod.
function fakeKubectl(nodes: KubeNode[], download: (round: number) => string) {
  const calls: string[][] = [];
  let round = 0;
  const kubectl: Kubectl = (args) => {
    calls.push(args);
    if (args[0] === "get" && args[1] === "nodes") return { status: 0, stdout: JSON.stringify({ items: nodes }) };
    if (args.includes("jsonpath={.status.podIP}")) return { status: 0, stdout: "pod-address" };
    if (args.includes("exec")) return { status: 0, stdout: download(++round) };
    return { status: 0, stdout: "" };
  };
  return { kubectl, calls };
}

const ok = () => `200 ${blobBytes}`;

describe("tools/rehearsal cross-site (STP 8 step 12)", () => {
  it("NFR-14 passes when 10 downloads of 10 MB finish in each direction", () => {
    const { kubectl, calls } = fakeKubectl([controlPlane, home, cloud], ok);
    const report = runCrossSite(kubectl, { mtu: 1230 });
    expect(report.failures).toEqual([]);
    expect(report.completed).toEqual({ "home->cloud": 10, "cloud->home": 10 });
    expect(calls.filter((c) => c.includes("exec"))).toHaveLength(20);
    expect(calls.at(-1)).toEqual(expect.arrayContaining(["delete", "namespace"]));
  });

  it("NFR-14 fails on a download cut short and on a status other than 200", () => {
    const { kubectl } = fakeKubectl([home, cloud], (round) =>
      round === 3 ? `200 ${blobBytes - 1}` : round === 4 ? `503 ${blobBytes}` : ok(),
    );
    const report = runCrossSite(kubectl, { mtu: 1230 });
    expect(report.completed["home->cloud"]).toBe(8);
    expect(report.failures).toHaveLength(2);
  });

  it("NFR-14 fails when the Cilium MTU is above 1230", () => {
    const { kubectl } = fakeKubectl([home, cloud], ok);
    expect(runCrossSite(kubectl, { mtu: 1280 }).failures).toEqual(["Cilium MTU 1280 is above 1230"]);
  });

  it("FR-13 creates nothing in the cluster when there is no cloud worker", () => {
    const { kubectl, calls } = fakeKubectl([controlPlane, home], ok);
    expect(() => runCrossSite(kubectl, { mtu: 1230 })).toThrow("no ready worker with provider gcp or aws");
    expect(calls).toHaveLength(1);
  });

  it("FR-13 removes the test namespace when a pod never gets ready", () => {
    const { kubectl, calls } = fakeKubectl([home, cloud], ok);
    const failingWait: Kubectl = (args, input) =>
      args.includes("wait") ? { status: 1, stdout: "" } : kubectl(args, input);
    expect(() => runCrossSite(failingWait, { mtu: 1230 })).toThrow("kubectl wait failed");
    expect(calls.at(-1)).toEqual(expect.arrayContaining(["delete", "namespace"]));
  });

  it("FR-13 pins one test pod to each node", () => {
    const manifest = crossSiteManifest({ home: "home", cloud: "cloud" });
    const ns = manifest.items.find((i) => i.kind === "Namespace");
    expect((ns?.metadata as { labels?: Record<string, string> })?.labels).toEqual({
      "pod-security.kubernetes.io/enforce": "restricted",
      "pod-security.kubernetes.io/warn": "restricted",
      "pod-security.kubernetes.io/audit": "restricted",
    });
    const pods = manifest.items.filter((i) => i.kind === "Pod");
    expect(pods.map((p) => p.spec?.nodeName)).toEqual(["home", "cloud"]);
    for (const pod of pods) {
      expect(pod.spec?.automountServiceAccountToken).toBe(false);
      expect(pod.spec?.securityContext).toMatchObject({
        runAsNonRoot: true,
        seccompProfile: { type: "RuntimeDefault" },
      });
    }
  });
});

const second = (n: number) => n * 1000;
const samples = (statuses: (number | null)[]) => statuses.map((status, i) => ({ at: second(i), status }));

describe("tools/rehearsal node loss (STP 8 step 18)", () => {
  const pod = (nodeName: string, ready = true) => ({ nodeName, ready });

  it("NFR-7 refuses to run with one worker", () => {
    expect(preflightNodeLoss([controlPlane, home], [pod("home"), pod("home")], "home", "cloud")).toContain(
      "needs two ready workers, found 1",
    );
  });

  it("NFR-7 refuses to run unless both named nodes hold a ready test replica", () => {
    expect(preflightNodeLoss([home, cloud], [pod("home"), pod("home")], "home", "cloud")).toContain(
      "no ready test replica on cloud",
    );
    expect(preflightNodeLoss([home, cloud], [pod("home"), pod("cloud", false)], "home", "cloud")).toContain(
      "no ready test replica on cloud",
    );
    expect(preflightNodeLoss([home, cloud], [pod("home"), pod("cloud")], "home", "home")).toContain(
      "the drained node and the cut node must differ",
    );
    expect(preflightNodeLoss([home, cloud], [pod("home"), pod("cloud")], "home", "cloud")).toEqual([]);
  });

  it("NFR-7 the drain passes only with no 5xx and no unanswered request", () => {
    expect(judgeDrain(samples([200, 200, 200]))).toEqual([]);
    expect(judgeDrain(samples([200, 503, null]))).toEqual(["1 responses were 5xx", "1 requests got no response"]);
    expect(judgeDrain([])).toEqual(["no request was sent"]);
  });

  it("NFR-8 errors are allowed only in the first 60 seconds after the network cut", () => {
    const run = (badAt: number) =>
      judgeCut(samples(Array.from({ length: 181 }, (_, i) => (i === badAt ? 502 : 200))), second(0));
    expect(run(59)).toEqual([]);
    expect(run(60)).toEqual(["1 responses were 5xx"]);
    expect(run(180)).toEqual(["1 responses were 5xx"]);
  });

  it("NFR-8 a run that stops within 60 seconds of the cut proves nothing", () => {
    expect(judgeCut(samples([200, 200]), second(0))).toEqual(["no request was sent"]);
  });

  it("NFR-8 the probe sends one request each second to a new address and records no response as null", async () => {
    let now = 0;
    const urls: string[] = [];
    const result = await probe("https://probe.example.test/page", {
      durationMs: 3000,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
      request: async (url) => {
        urls.push(url);
        if (urls.length === 2) throw new Error("timeout");
        return 200;
      },
    });
    expect(result).toEqual([
      { at: 0, status: 200 },
      { at: 1000, status: null },
      { at: 2000, status: 200 },
    ]);
    expect(new Set(urls).size).toBe(3);
  });
});
