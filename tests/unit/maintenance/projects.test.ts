import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjects } from "../../../workers/maintenance/src/projects.ts";
import { blogConfig, loadPages, PROJECTS_DIR, WORKER_DIR } from "./helpers.ts";

const pages = loadPages();

describe("maintenance Worker project configs", () => {
  it("FR-53 the build fails for a locale prefix with no page", () => {
    expect(() => buildProjects({ blog: { ...blogConfig, localePrefixes: ["/kr/", "/ja/"] } }, pages)).toThrow(/ja/);
    expect(() => buildProjects({ blog: { ...blogConfig, defaultLocale: "ja" } }, pages)).toThrow(/ja/);
  });

  it("FR-21 the build fails for a config with an unknown or missing key", () => {
    expect(() => buildProjects({ blog: { ...blogConfig, pickLocale: [] } }, pages)).toThrow(/pickLocale/);
    const { nonPageHeaders: _, ...missing } = blogConfig;
    expect(() => buildProjects({ blog: missing }, pages)).toThrow(/nonPageHeaders/);
    expect(() => buildProjects({ blog: { ...blogConfig, localePrefixes: ["/en"] } }, pages)).toThrow(/\/en/);
  });

  it("FR-53 every project config in the repo builds", () => {
    const bundle = readFileSync(join(WORKER_DIR, "src/bundle.ts"), "utf8");
    const names = readdirSync(PROJECTS_DIR);
    expect(names.length).toBeGreaterThan(0);
    const configs: Record<string, unknown> = {};
    for (const name of names) {
      configs[name] = JSON.parse(readFileSync(join(PROJECTS_DIR, name, "config.json"), "utf8"));
      expect(bundle, `bundle.ts imports ${name}`).toContain(`../projects/${name}/config.json`);
    }
    expect(() => buildProjects(configs, pages)).not.toThrow();
  });
});
