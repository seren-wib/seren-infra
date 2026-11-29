// Node selection for the rehearsal checks (STP 8 steps 12 and 18).

export type Kubectl = (args: string[], input?: string) => { status: number; stdout: string };

export type KubeNode = {
  metadata: { name: string; labels?: Record<string, string> };
  status: { conditions: { type: string; status: string }[] };
};

const cloudProviders = ["gcp", "aws"];

export function isReady(node: KubeNode): boolean {
  return node.status.conditions.some((c) => c.type === "Ready" && c.status === "True");
}

// The control plane VM is also a Google Cloud node, but it runs no workload (DR-5).
export function readyWorkers(nodes: KubeNode[]): KubeNode[] {
  return nodes.filter(
    (n) => !("node-role.kubernetes.io/control-plane" in (n.metadata.labels ?? {})) && isReady(n),
  );
}

export function pickCrossSite(nodes: KubeNode[]): { home: string; cloud: string } {
  const workers = readyWorkers(nodes);
  const byProvider = (providers: string[], text: string) => {
    const found = workers.find((n) => providers.includes(n.metadata.labels?.provider ?? ""));
    if (!found) throw new Error(`no ready worker with provider ${text}`);
    return found.metadata.name;
  };
  return {
    home: byProvider(["homelab"], "homelab"),
    cloud: byProvider(cloudProviders, cloudProviders.join(" or ")),
  };
}

export function run(kubectl: Kubectl, args: string[], input?: string): string {
  const result = kubectl(args, input);
  if (result.status !== 0) {
    const verb = args[0] === "-n" ? args[2] : args[0];
    throw new Error(`kubectl ${verb} failed`);
  }
  return result.stdout;
}

export function getNodes(kubectl: Kubectl): KubeNode[] {
  return JSON.parse(run(kubectl, ["get", "nodes", "-o", "json"])).items;
}
