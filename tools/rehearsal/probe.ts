// probe (STP 8): one request each second, counting status codes and when errors happened.
// Also the pass rules of STP 8 step 18, losing one node (NFR-7, NFR-8).

import { readyWorkers, type KubeNode } from "./nodes.ts";

export type Sample = { at: number; status: number | null }; // null: no response

const cutGraceMs = 60_000; // NFR-8

export async function probe(
  url: string,
  options: {
    durationMs?: number;
    stopped?: () => boolean;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    request?: (url: string) => Promise<number>;
  } = {},
): Promise<Sample[]> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const request =
    options.request ??
    (async (target: string) => {
      const response = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      await response.arrayBuffer();
      return response.status;
    });
  const start = now();
  const stopped = options.stopped ?? (() => false);
  const pending: Promise<Sample>[] = [];
  for (let seq = 0; !stopped() && (options.durationMs === undefined || now() - start < options.durationMs); seq++) {
    const target = new URL(url);
    target.searchParams.set("rehearsal", `${start}-${seq}`); // a new address, so the edge cache cannot answer
    const at = now();
    // A slow answer must not delay the next request.
    pending.push(
      request(target.href).then(
        (status) => ({ at, status }),
        () => ({ at, status: null }),
      ),
    );
    await sleep(1000);
  }
  return Promise.all(pending);
}

function errors(samples: Sample[]): string[] {
  if (samples.length === 0) return ["no request was sent"];
  const failures: string[] = [];
  const server = samples.filter((s) => s.status !== null && s.status >= 500).length;
  const silent = samples.filter((s) => s.status === null).length;
  if (server > 0) failures.push(`${server} responses were 5xx`);
  if (silent > 0) failures.push(`${silent} requests got no response`);
  return failures;
}

export function judgeDrain(samples: Sample[]): string[] {
  return errors(samples);
}

export function judgeCut(samples: Sample[], cutAt: number): string[] {
  return errors(samples.filter((s) => s.at >= cutAt + cutGraceMs));
}

export function preflightNodeLoss(
  nodes: KubeNode[],
  replicas: { nodeName: string; ready: boolean }[],
  drain: string,
  cut: string,
): string[] {
  const workers = readyWorkers(nodes).map((n) => n.metadata.name);
  if (workers.length < 2) return [`needs two ready workers, found ${workers.length}`];
  const failures: string[] = [];
  if (drain === cut) failures.push("the drained node and the cut node must differ");
  for (const name of new Set([drain, cut])) {
    if (!workers.includes(name)) failures.push(`${name} is not a ready worker`);
    else if (!replicas.some((r) => r.ready && r.nodeName === name)) failures.push(`no ready test replica on ${name}`);
  }
  return failures;
}
