// PROBE_URL=<test hostname URL> npm run rehearse:node-loss -- <node to drain> <node to cut>
// STP 8 step 18 (NFR-7, NFR-8). Fails until two workers each hold a test replica.
// PROBE_URL is never printed (DR-2).

import { createInterface } from "node:readline/promises";
import { kubectl } from "./kubectl.ts";
import { getNodes, readyWorkers, run } from "./nodes.ts";
import { judgeCut, judgeDrain, preflightNodeLoss, probe, type Sample } from "./probe.ts";

const namespace = "test-smoke";
const [drain, cut] = process.argv.slice(2);
const url = process.env.PROBE_URL;

function replicas() {
  const pods = JSON.parse(run(kubectl, ["-n", namespace, "get", "pods", "-o", "json"])).items;
  return pods.map((p: any) => ({
    nodeName: p.spec.nodeName as string,
    ready:
      !p.metadata.deletionTimestamp &&
      (p.status.conditions ?? []).some((c: any) => c.type === "Ready" && c.status === "True"),
  }));
}

function stopOn(failures: string[]) {
  if (failures.length === 0) return;
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}

function summary(samples: Sample[]) {
  const counts: Record<string, number> = {};
  for (const s of samples) counts[s.status ?? "none"] = (counts[s.status ?? "none"] ?? 0) + 1;
  const bad = samples.filter((s) => s.status === null || s.status >= 500).map((s) => new Date(s.at).toISOString());
  return `${samples.length} requests ${JSON.stringify(counts)}${bad.length ? `, errors at ${bad.join(" ")}` : ""}`;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

try {
  if (!drain || !cut || !url) {
    stopOn(["usage: PROBE_URL=<url> npm run rehearse:node-loss -- <node to drain> <node to cut>"]);
  }
  stopOn(preflightNodeLoss(getNodes(kubectl), replicas(), drain, cut));

  // Phase 1: drain. kubectl runs asynchronously so the probe keeps sending.
  let finished = false;
  const during = probe(url!, { stopped: () => finished });
  const { spawn } = await import("node:child_process");
  const code = await new Promise<number>((done) => {
    spawn("kubectl", ["drain", drain, "--ignore-daemonsets", "--delete-emptydir-data", "--timeout=300s"], {
      stdio: "inherit",
    }).on("close", (status) => done(status ?? 1));
  });
  await wait(30_000);
  finished = true;
  const drained = await during;
  run(kubectl, ["uncordon", drain]);
  console.log(`drain: ${summary(drained)}`);
  stopOn(code === 0 ? judgeDrain(drained) : ["kubectl drain failed"]);

  // Pods do not move back on their own. Restart so both nodes hold a replica again.
  run(kubectl, ["-n", namespace, "rollout", "restart", "deployment"]);
  run(kubectl, ["-n", namespace, "rollout", "status", "deployment", "--timeout=300s"]);
  stopOn(preflightNodeLoss(getNodes(kubectl), replicas(), drain, cut));

  // Phase 2: the operator cuts the other node's network.
  let stop = false;
  const after = probe(url!, { stopped: () => stop });
  const input = createInterface({ input: process.stdin, output: process.stdout });
  await input.question(`Cut the network of ${cut} now, then press Enter. Keep it cut until the result. `);
  input.close();
  const cutAt = Date.now();
  await wait(180_000);
  stop = true;
  const samples = await after;
  const stillReady = readyWorkers(getNodes(kubectl)).some((n) => n.metadata.name === cut);
  console.log(`cut at ${new Date(cutAt).toISOString()}: ${summary(samples)}`);
  stopOn(stillReady ? [`${cut} is still Ready, so its network was not cut`] : judgeCut(samples, cutAt));
  console.log("PASS");
} catch (error) {
  stopOn([(error as Error).message]);
}
