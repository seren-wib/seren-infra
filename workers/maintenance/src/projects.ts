// Project settings for the shared maintenance Worker (SDD 4.4.1, 4.9.1).
// Every check here runs when the Worker module loads, so a bad config fails the
// unit tests and the Worker upload instead of serving a wrong page (FR-21, FR-53).

export interface ProjectConfig {
  localePrefixes: string[];
  defaultLocale: string;
  nonPagePrefixes: string[];
  nonPageHeaders: string[];
}

export interface Project extends ProjectConfig {
  /** Locale → maintenance page HTML, only the locales this project can pick. */
  pages: Record<string, string>;
}

const KEYS = ["localePrefixes", "defaultLocale", "nonPagePrefixes", "nonPageHeaders"] as const;
const LOCALE_PREFIX = /^\/([a-z]{2,3}(?:-[a-z0-9]+)*)\/$/i;

/** `/en/` → `en`. */
export function localeOfPrefix(prefix: string): string {
  const match = LOCALE_PREFIX.exec(prefix);
  if (!match) throw new Error(`locale prefix ${JSON.stringify(prefix)} is not shaped like /<locale>/`);
  return match[1];
}

function stringList(name: string, key: string, value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new Error(`${name}: ${key} must be a list of strings`);
  }
  return value;
}

function parseConfig(name: string, raw: unknown): ProjectConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error(`${name}: config must be an object`);
  const extra = Object.keys(raw).filter((k) => !(KEYS as readonly string[]).includes(k));
  if (extra.length > 0) throw new Error(`${name}: unknown config key ${extra.join(", ")}`);
  const missing = KEYS.filter((k) => !(k in raw));
  if (missing.length > 0) throw new Error(`${name}: missing config key ${missing.join(", ")}`);
  const r = raw as Record<string, unknown>;
  if (typeof r.defaultLocale !== "string") throw new Error(`${name}: defaultLocale must be a string`);
  const nonPagePrefixes = stringList(name, "nonPagePrefixes", r.nonPagePrefixes);
  for (const p of nonPagePrefixes) {
    if (!p.startsWith("/")) throw new Error(`${name}: non-page prefix ${JSON.stringify(p)} must start with /`);
  }
  return {
    localePrefixes: stringList(name, "localePrefixes", r.localePrefixes),
    defaultLocale: r.defaultLocale,
    nonPagePrefixes,
    nonPageHeaders: stringList(name, "nonPageHeaders", r.nonPageHeaders),
  };
}

/** Checks every project config against the shared pages and attaches the pages each one can pick. */
export function buildProjects(configs: Record<string, unknown>, pages: Record<string, string>): Record<string, Project> {
  const projects: Record<string, Project> = {};
  for (const [name, raw] of Object.entries(configs)) {
    const config = parseConfig(name, raw);
    const locales = new Set([config.defaultLocale]);
    for (const prefix of config.localePrefixes) {
      try {
        locales.add(localeOfPrefix(prefix));
      } catch (error) {
        throw new Error(`${name}: ${(error as Error).message}`);
      }
    }
    const own: Record<string, string> = {};
    for (const locale of locales) {
      const html = pages[locale];
      if (html === undefined) throw new Error(`${name}: no maintenance page for locale ${locale} (pages/${locale}.html)`);
      own[locale] = html;
    }
    projects[name] = { ...config, pages: own };
  }
  return projects;
}

/** Turns the `PROJECT_BY_HOST` JSON (hostname → project name, SDD 10) into hostname → project. */
export function routeHosts(projectByHost: string, projects: Record<string, Project>): Record<string, Project> {
  const parsed: unknown = JSON.parse(projectByHost);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("PROJECT_BY_HOST must be a JSON object");
  }
  const byHost: Record<string, Project> = {};
  for (const [host, name] of Object.entries(parsed)) {
    const project = typeof name === "string" ? projects[name] : undefined;
    if (!project) throw new Error(`PROJECT_BY_HOST names a project with no config: ${String(name)}`);
    byHost[host.toLowerCase()] = project;
  }
  return byHost;
}
