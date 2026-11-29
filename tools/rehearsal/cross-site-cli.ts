// npm run rehearse:cross-site — STP 8 step 12 (FR-13, NFR-14). Fails until a cloud worker is Ready.

import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { runCrossSite } from "./cross-site.ts";
import { kubectl } from "./kubectl.ts";

const values = parse(readFileSync(new URL("../../bootstrap/cilium/values.yaml", import.meta.url), "utf8"));
const started = Date.now();
try {
  const { failures, completed } = runCrossSite(kubectl, { mtu: values.MTU });
  console.log(`Cilium MTU ${values.MTU}`);
  for (const [direction, count] of Object.entries(completed)) {
    console.log(`${direction}: ${count}/10 downloads of 10 MB with status 200`);
  }
  console.log(`${Math.round((Date.now() - started) / 1000)} s`);
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(failures.length === 0 ? 0 : 1);
} catch (error) {
  console.error(`FAIL ${(error as Error).message}`);
  process.exit(1);
}
