import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const WORKER_DIR = join(import.meta.dirname, "../../../workers/maintenance");
export const PAGES_DIR = join(WORKER_DIR, "pages");
export const PROJECTS_DIR = join(WORKER_DIR, "projects");

/** The real shared maintenance pages, keyed by locale (file name without `.html`). */
export function loadPages(): Record<string, string> {
  const pages: Record<string, string> = {};
  for (const file of readdirSync(PAGES_DIR)) {
    if (file.endsWith(".html")) pages[file.slice(0, -".html".length)] = readFileSync(join(PAGES_DIR, file), "utf8");
  }
  return pages;
}

/** A config shaped like the one kibotos-blog emits (SDD 4.4.1). */
export const blogConfig = {
  localePrefixes: ["/kr/", "/en/"],
  defaultLocale: "kr",
  nonPagePrefixes: ["/_next/", "/data/", "/og/", "/static/"],
  nonPageHeaders: ["RSC"],
};

/** A second test project whose locale prefixes and non-page rules differ from the blog's. */
export const otherConfig = {
  localePrefixes: ["/en/"],
  defaultLocale: "en",
  nonPagePrefixes: ["/api/"],
  nonPageHeaders: [],
};

export const HOST_A = "a.example.test";
export const HOST_B = "b.example.test";

export function originReturning(status: number): typeof fetch {
  return async () => new Response(status === 304 ? null : `origin ${status}`, { status });
}
