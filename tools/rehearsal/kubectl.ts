// kubectl for the rehearsal CLIs. Uses the operator's KUBECONFIG.

import { spawnSync } from "node:child_process";
import type { Kubectl } from "./nodes.ts";

export const kubectl: Kubectl = (args, input) => {
  const result = spawnSync("kubectl", args, { input, encoding: "utf8", maxBuffer: 1 << 24 });
  // stderr goes to the operator's terminal only; results written down must not hold addresses (STP 8).
  if (result.status !== 0 && result.stderr) process.stderr.write(result.stderr);
  return { status: result.status ?? 1, stdout: result.stdout ?? "" };
};
