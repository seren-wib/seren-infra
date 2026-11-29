import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadZoneFile, runZoneCheck, zoneDiff, type ZoneState } from "../../../tools/zone-check/check.ts";

const FIXTURES = join(import.meta.dirname, "../../fixtures/cloudflare");
const ZONE_FILE = join(import.meta.dirname, "../../../cloudflare/zone.yaml");
const FAKE_ZONE_ID = "00000000000000000000000000000000";

function fixture(name: string) {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}

function matchingState(): ZoneState {
  return { settings: fixture("settings.json").result, botManagement: fixture("bot-management.json").result };
}

function fakeApi(state: ZoneState): typeof fetch {
  return async (input) => {
    const url = String(input);
    const body = url.endsWith(`/zones/${FAKE_ZONE_ID}/settings`)
      ? state.settings
      : url.endsWith(`/zones/${FAKE_ZONE_ID}/bot_management`)
        ? state.botManagement
        : undefined;
    if (body === undefined) return new Response(JSON.stringify({ success: false }), { status: 404 });
    return new Response(JSON.stringify({ success: true, errors: [], messages: [], result: body }), { status: 200 });
  };
}

describe("zone check", () => {
  const desired = loadZoneFile(readFileSync(ZONE_FILE, "utf8"));

  it("FR-19 zoneDiff reports a setting that differs from zone.yaml", () => {
    const state = matchingState();
    state.settings = state.settings.map((s) => (s.id === "rocket_loader" ? { ...s, value: "on" } : s));
    expect(zoneDiff(desired, state)).toEqual([{ name: "settings.rocket_loader", want: "off", got: "on" }]);
  });

  it("FR-19 zoneDiff reports nothing when the zone matches", () => {
    expect(zoneDiff(desired, matchingState())).toEqual([]);
  });

  it("FR-19 zone-check exits non-zero and lists every difference", async () => {
    const state = matchingState();
    state.settings = state.settings.map((s) => (s.id === "always_use_https" ? { ...s, value: "off" } : s));
    state.botManagement = { ...state.botManagement, fight_mode: true };
    const lines: string[] = [];
    const code = await runZoneCheck({
      zoneFile: ZONE_FILE,
      env: { CLOUDFLARE_API_TOKEN: "fake-token", CLOUDFLARE_ZONE_ID: FAKE_ZONE_ID },
      fetch: fakeApi(state),
      log: (line) => lines.push(line),
    });
    expect(code).not.toBe(0);
    const out = lines.join("\n");
    expect(out).toContain("settings.always_use_https");
    expect(out).toContain("bot_management.fight_mode");
    expect(out).not.toContain(FAKE_ZONE_ID);
  });

  it("FR-19 zone-check checks every zone in CLOUDFLARE_ZONE_ID", async () => {
    const second = "11111111111111111111111111111111";
    const drifted = matchingState();
    drifted.settings = drifted.settings.map((s) => (s.id === "rocket_loader" ? { ...s, value: "on" } : s));
    const both: typeof fetch = async (input, init) => {
      const url = String(input);
      return url.includes(second) ? fakeApi(drifted)(url.replace(second, FAKE_ZONE_ID), init) : fakeApi(matchingState())(input, init);
    };
    const lines: string[] = [];
    const code = await runZoneCheck({
      zoneFile: ZONE_FILE,
      env: { CLOUDFLARE_API_TOKEN: "fake-token", CLOUDFLARE_ZONE_ID: `${FAKE_ZONE_ID}, ${second}` },
      fetch: both,
      log: (line) => lines.push(line),
    });
    expect(code).toBe(1);
    const out = lines.join("\n");
    expect(out).toContain("zone 2 settings.rocket_loader");
    expect(out).not.toContain("zone 1 settings.");
    expect(out).not.toContain(second);
  });
});
