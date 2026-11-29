// npm run test:rules — extracts spec.groups from the PrometheusRule files and runs `promtool test rules` (STP 2.6).

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";

const root = resolve(import.meta.dirname, "../..");
const rulesDir = join(root, "platform/monitoring/rules");
const groups = readdirSync(rulesDir)
  .filter((file) => file.endsWith(".yaml"))
  .flatMap((file) => parse(readFileSync(join(rulesDir, file), "utf8")).spec.groups);

const work = mkdtempSync(join(tmpdir(), "rules-test-"));
writeFileSync(join(work, "rules.yaml"), stringify({ groups }));
copyFileSync(join(root, "tests/rules/alerts.test.yaml"), join(work, "alerts.test.yaml"));
const result = spawnSync("promtool", ["test", "rules", "alerts.test.yaml"], { cwd: work, stdio: "inherit" });
rmSync(work, { recursive: true, force: true });
if (result.error) console.error(`cannot run promtool: ${result.error.message}`);
process.exit(result.status ?? 1);
