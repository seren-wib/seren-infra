// STP 8 step 12: Pods on nodes at different sites (FR-13, NFR-14).
// One test Pod on a homelab worker and one on a cloud worker download 10 MB from each other
// 10 times in each direction. Pod addresses are never printed (DR-2).

import { getNodes, pickCrossSite, run, type Kubectl } from "./nodes.ts";

export type { Kubectl } from "./nodes.ts";

export const testNamespace = "rehearsal-cross-site";
const maxMtu = 1230; // Tailscale 1280 minus 50 bytes of VXLAN (SDD 3.2)
const blobBytes = 10 * 1024 * 1024;
const rounds = 10;

type Manifest = {
  apiVersion: string;
  kind: "List";
  items: {
    apiVersion: string;
    kind: string;
    metadata: { name: string; namespace?: string; labels?: Record<string, string> };
    spec?: { nodeName?: string; automountServiceAccountToken?: boolean } & Record<string, unknown>;
  }[];
};

export function crossSiteManifest(nodes: { home: string; cloud: string }): Manifest {
  const resources = { requests: { cpu: "50m", memory: "64Mi" }, limits: { memory: "128Mi" } };
  const containerSecurityContext = { allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } };
  const pod = (name: "home" | "cloud") => ({
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name, namespace: testNamespace },
    spec: {
      nodeName: nodes[name],
      automountServiceAccountToken: false,
      restartPolicy: "Never",
      securityContext: { runAsNonRoot: true, runAsUser: 65534, seccompProfile: { type: "RuntimeDefault" } },
      containers: [
        {
          name: "server",
          image: "busybox:1.37.0",
          command: [
            "sh",
            "-c",
            "mkdir -p /tmp/www && dd if=/dev/zero of=/tmp/www/blob bs=1048576 count=10 && exec httpd -f -p 8080 -h /tmp/www",
          ],
          readinessProbe: { httpGet: { path: "/blob", port: 8080 } },
          resources,
          securityContext: containerSecurityContext,
        },
        {
          name: "client",
          image: "curlimages/curl:8.17.0",
          command: ["sleep", "3600"],
          resources,
          securityContext: containerSecurityContext,
        },
      ],
    },
  });
  return {
    apiVersion: "v1",
    kind: "List",
    items: [
      {
        apiVersion: "v1",
        kind: "Namespace",
        metadata: {
          name: testNamespace,
          labels: {
            "pod-security.kubernetes.io/enforce": "restricted",
            "pod-security.kubernetes.io/warn": "restricted",
            "pod-security.kubernetes.io/audit": "restricted",
          },
        },
      },
      pod("home"),
      pod("cloud"),
    ],
  };
}

export function runCrossSite(kubectl: Kubectl, options: { mtu: number }) {
  const nodes = pickCrossSite(getNodes(kubectl)); // fails before anything is created
  const failures: string[] = [];
  if (options.mtu > maxMtu) failures.push(`Cilium MTU ${options.mtu} is above ${maxMtu}`);
  const completed = { "home->cloud": 0, "cloud->home": 0 };

  try {
    run(kubectl, ["apply", "-f", "-"], JSON.stringify(crossSiteManifest(nodes)));
    run(kubectl, ["-n", testNamespace, "wait", "--for=condition=Ready", "pod", "--all", "--timeout=180s"]);
    for (const [from, to] of [["home", "cloud"], ["cloud", "home"]] as const) {
      const address = run(kubectl, ["-n", testNamespace, "get", "pod", to, "-o", "jsonpath={.status.podIP}"]).trim();
      for (let round = 1; round <= rounds; round++) {
        const result = kubectl([
          "-n", testNamespace, "exec", from, "-c", "client", "--",
          "curl", "-s", "-o", "/dev/null", "--max-time", "60",
          "-w", "%{http_code} %{size_download}", `http://${address}:8080/blob`,
        ]);
        const [status, size] = result.stdout.trim().split(" ").map(Number);
        if (result.status === 0 && status === 200 && size === blobBytes) {
          completed[`${from}->${to}`]++;
        } else {
          failures.push(
            `${from}->${to} download ${round}: exit ${result.status}, status ${status || 0}, ${size || 0} of ${blobBytes} bytes`,
          );
        }
      }
    }
  } finally {
    kubectl(["delete", "namespace", testNamespace, "--ignore-not-found", "--wait=false"]);
  }
  return { failures, completed };
}
