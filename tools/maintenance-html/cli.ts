// npm run check:maintenance-html — fails when a page in workers/maintenance/pages/ loads anything external (FR-50).

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkMaintenanceHtml } from "./check.ts";

const dir = join(import.meta.dirname, "../../workers/maintenance/pages");
const files = readdirSync(dir).filter((file) => file.endsWith(".html"));
let failures = 0;
for (const file of files) {
  for (const finding of checkMaintenanceHtml(readFileSync(join(dir, file), "utf8"))) {
    console.error(`pages/${file}: external ${finding}`);
    failures += 1;
  }
}
if (files.length === 0) {
  console.error("no maintenance pages found");
  process.exit(1);
}
console.log(`checked ${files.length} maintenance pages, ${failures} external targets`);
process.exit(failures === 0 ? 0 : 1);
