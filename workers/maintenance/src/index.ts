// Thin Worker entry: fail open first, then hand the request to the pure `handle` (FR-26, SDD 4.4.1).

import { projects } from "./bundle.ts";
import { handle, type HandleConfig } from "./handle.ts";
import { routeHosts } from "./projects.ts";

export interface Env {
  /** hostname → project name JSON, set at deploy time from a GitHub Actions secret (SDD 10). */
  PROJECT_BY_HOST: string;
}

interface Context {
  passThroughOnException(): void;
}

let cached: { source: string; config: HandleConfig } | undefined;

function configFor(env: Env): HandleConfig {
  if (cached?.source !== env.PROJECT_BY_HOST) {
    cached = { source: env.PROJECT_BY_HOST, config: { projectByHost: routeHosts(env.PROJECT_BY_HOST, projects) } };
  }
  return cached.config;
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    ctx.passThroughOnException();
    return handle(request, (input) => fetch(input), configFor(env));
  },
};
