// Request handling of the shared maintenance Worker as pure functions (SDD 4.4.2, 4.4.3).
// `handle` takes `fetch` as an argument so the unit tests run it with fake origin responses.

import type { Project } from "./projects.ts";

export interface HandleConfig {
  /** Lower-case hostname → project. Hosts missing here get the origin response untouched. */
  projectByHost: Record<string, Project>;
}

/** Status codes that mean the request never reached a working origin (SDD 4.4.2). */
const ORIGIN_DOWN = new Set([502, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);

/** How the Gateway (Envoy) starts the body of a 503 it makes itself, without the project's answer. */
const GATEWAY_503 = ["upstream connect error or disconnect/reset before headers", "no healthy upstream"];

export const RETRY_AFTER_SECONDS = 60;

export function isOriginDown(status: number): boolean {
  return ORIGIN_DOWN.has(status);
}

/** A page request has no dot in its last path segment, no non-page prefix and no non-page header (FR-24). */
export function isPageRequest(request: Request, project: Project): boolean {
  const path = new URL(request.url).pathname;
  const last = path.slice(path.lastIndexOf("/") + 1);
  if (last.includes(".")) return false;
  if (project.nonPagePrefixes.some((prefix) => path.startsWith(prefix))) return false;
  return !project.nonPageHeaders.some((header) => request.headers.has(header));
}

/** The locale of the first matching locale prefix, else the project's default (FR-53). */
export function pickLocale(path: string, project: Project): string {
  const prefix = project.localePrefixes.find((p) => path.startsWith(p));
  return prefix === undefined ? project.defaultLocale : prefix.slice(1, -1);
}

/** A 503 is passed on when the project sent it. It means "origin down" only when the Gateway made it. */
async function isGatewayUnavailable(response: Response): Promise<boolean> {
  if (response.status !== 503) return false;
  const body = await response.clone().text();
  return GATEWAY_503.some((start) => body.startsWith(start));
}

export function maintenanceResponse(request: Request, project: Project): Response {
  const headers = new Headers({
    "Retry-After": String(RETRY_AFTER_SECONDS),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (!isPageRequest(request, project)) {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    return new Response("", { status: 503, headers });
  }
  headers.set("Content-Type", "text/html; charset=utf-8");
  const html = project.pages[pickLocale(new URL(request.url).pathname, project)];
  return new Response(html, { status: 503, headers });
}

export async function handle(request: Request, origin: typeof fetch, config: HandleConfig): Promise<Response> {
  const project = config.projectByHost[new URL(request.url).hostname.toLowerCase()];
  if (!project) return origin(request);
  let response: Response;
  try {
    response = await origin(request);
  } catch {
    return maintenanceResponse(request, project);
  }
  const down = isOriginDown(response.status) || (await isGatewayUnavailable(response));
  return down ? maintenanceResponse(request, project) : response;
}
