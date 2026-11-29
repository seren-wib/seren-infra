// npm run check:zone — FR-19, STP 7.1 job 7. Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID.

import { join } from "node:path";
import { runZoneCheck } from "./check.ts";

const code = await runZoneCheck({
  zoneFile: join(import.meta.dirname, "../../cloudflare/zone.yaml"),
  env: process.env,
  fetch,
  log: (line) => console.log(line),
});
process.exit(code);
