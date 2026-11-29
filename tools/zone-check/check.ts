// FR-19: compare the Cloudflare zone with cloudflare/zone.yaml and list every difference (SDD 4.3.6).

import { readFileSync } from "node:fs";
import { parse } from "yaml";

type Scalar = string | number | boolean | null;

export interface ZoneFile {
  settings: Record<string, Scalar>;
  bot_management: Record<string, Scalar>;
}

export interface ZoneState {
  /** `result` of GET /zones/{id}/settings */
  settings: { id: string; value: unknown }[];
  /** `result` of GET /zones/{id}/bot_management */
  botManagement: Record<string, unknown>;
}

export interface Difference {
  name: string;
  want: Scalar;
  got: unknown;
}

const API = "https://api.cloudflare.com/client/v4";

export function loadZoneFile(text: string): ZoneFile {
  const raw = parse(text) as Partial<ZoneFile> | null;
  const settings = raw?.settings ?? {};
  const bot = raw?.bot_management ?? {};
  for (const [section, values] of Object.entries({ settings, bot_management: bot })) {
    for (const [key, value] of Object.entries(values)) {
      if (value !== null && typeof value === "object") throw new Error(`zone.yaml: ${section}.${key} must be a scalar`);
    }
  }
  return { settings, bot_management: bot };
}

export function zoneDiff(desired: ZoneFile, state: ZoneState): Difference[] {
  const differences: Difference[] = [];
  const actual = new Map(state.settings.map((s) => [s.id, s.value]));
  for (const [id, want] of Object.entries(desired.settings)) {
    const got = actual.has(id) ? actual.get(id) : "(missing)";
    if (got !== want) differences.push({ name: `settings.${id}`, want, got });
  }
  for (const [key, want] of Object.entries(desired.bot_management)) {
    const got = key in state.botManagement ? state.botManagement[key] : "(missing)";
    if (got !== want) differences.push({ name: `bot_management.${key}`, want, got });
  }
  return differences;
}

async function getResult(fetchFn: typeof fetch, token: string, path: string): Promise<unknown> {
  const response = await fetchFn(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await response.json().catch(() => ({}))) as { success?: boolean; result?: unknown };
  if (!response.ok || body.success !== true) {
    // The path holds the zone ID, so name only the endpoint.
    throw new Error(`Cloudflare API ${path.slice(path.lastIndexOf("/") + 1)} failed with HTTP ${response.status}`);
  }
  return body.result;
}

export interface RunOptions {
  zoneFile: string;
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  log: (line: string) => void;
}

/** Returns the process exit code: 0 when the zone matches, 1 on differences, 2 when it cannot check. */
export async function runZoneCheck(options: RunOptions): Promise<number> {
  const token = options.env.CLOUDFLARE_API_TOKEN;
  const zoneId = options.env.CLOUDFLARE_ZONE_ID;
  if (!token || !zoneId) {
    options.log("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required");
    return 2;
  }
  const desired = loadZoneFile(readFileSync(options.zoneFile, "utf8"));
  let state: ZoneState;
  try {
    state = {
      settings: (await getResult(options.fetch, token, `/zones/${zoneId}/settings`)) as ZoneState["settings"],
      botManagement: (await getResult(options.fetch, token, `/zones/${zoneId}/bot_management`)) as ZoneState["botManagement"],
    };
  } catch (error) {
    options.log((error as Error).message);
    return 2;
  }
  const differences = zoneDiff(desired, state);
  for (const d of differences) options.log(`${d.name}: want ${JSON.stringify(d.want)}, got ${JSON.stringify(d.got)}`);
  options.log(`${differences.length} difference(s) from cloudflare/zone.yaml`);
  return differences.length === 0 ? 0 : 1;
}
