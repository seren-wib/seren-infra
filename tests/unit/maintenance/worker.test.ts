import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
vi.mock("../../../workers/maintenance/src/handle.ts", () => ({
  handle: () => {
    calls.push("handle");
    throw new Error("boom");
  },
}));
vi.mock("../../../workers/maintenance/src/bundle.ts", () => ({ projects: {} }));

const { default: worker } = await import("../../../workers/maintenance/src/index.ts");

describe("maintenance Worker fetch handler", () => {
  it("FR-26 the fetch handler calls passThroughOnException before handle", async () => {
    const ctx = { passThroughOnException: () => void calls.push("passThroughOnException"), waitUntil: () => {} };
    await expect(
      worker.fetch(new Request("https://a.example.test/"), { PROJECT_BY_HOST: "{}" }, ctx),
    ).rejects.toThrow("boom");
    expect(calls).toEqual(["passThroughOnException", "handle"]);
  });
});
