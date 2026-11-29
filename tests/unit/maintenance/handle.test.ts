import { describe, expect, it } from "vitest";
import { handle, maintenanceResponse } from "../../../workers/maintenance/src/handle.ts";
import { buildProjects, routeHosts } from "../../../workers/maintenance/src/projects.ts";
import { blogConfig, HOST_A, HOST_B, loadPages, originReturning, otherConfig } from "./helpers.ts";

const pages = loadPages();
const projects = buildProjects({ blog: blogConfig, other: otherConfig }, pages);
const config = { projectByHost: routeHosts(JSON.stringify({ [HOST_A]: "blog", [HOST_B]: "other" }), projects) };
const DOWN = [502, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530];

function get(host: string, path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://${host}${path}`, { headers });
}

describe("maintenance Worker handle", () => {
  it("FR-21 handle applies each project's own config by host", async () => {
    const down = originReturning(530);
    const aNonPage = await handle(get(HOST_A, "/_next/app"), down, config);
    expect(aNonPage.status).toBe(503);
    expect(aNonPage.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await aNonPage.text()).toBe("");
    // /api/ is a non-page prefix only for the other project
    expect(await (await handle(get(HOST_A, "/api/posts"), down, config)).text()).toBe(pages.kr);
    const bApi = await handle(get(HOST_B, "/api/posts"), down, config);
    expect(bApi.status).toBe(503);
    expect(await bApi.text()).toBe("");
    // each host uses its own default locale and prefixes
    expect(await (await handle(get(HOST_A, "/"), down, config)).text()).toBe(pages.kr);
    expect(await (await handle(get(HOST_B, "/"), down, config)).text()).toBe(pages.en);
    expect(await (await handle(get(HOST_A, "/en/post"), down, config)).text()).toBe(pages.en);
    expect(await (await handle(get(HOST_B, "/kr/post"), down, config)).text()).toBe(pages.en);
  });

  it("FR-21 handle passes the origin response through for a host with no project", async () => {
    const origin = new Response("tunnel down", { status: 530 });
    const res = await handle(get("unknown.example.test", "/"), async () => origin, config);
    expect(res).toBe(origin);
  });

  it("FR-22 handle shows the page for a 503 that the Gateway made itself", async () => {
    // Cilium Gateway (Envoy) answers this way when the backend has no Pod or cannot be reached.
    for (const body of [
      "upstream connect error or disconnect/reset before headers. reset reason: connection timeout",
      "no healthy upstream",
    ]) {
      const res = await handle(get(HOST_A, "/kr/post"), async () => new Response(body, { status: 503 }), config);
      expect(res.status, body).toBe(503);
      expect(res.headers.get("retry-after")).toBe("60");
      expect(await res.text()).toBe(pages.kr);
    }
  });

  it("FR-22 handle passes a 503 that the project made itself", async () => {
    const own = new Response("busy, try later: upstream connect error", { status: 503, headers: { "Retry-After": "5" } });
    const res = await handle(get(HOST_A, "/kr/post"), async () => own, config);
    expect(res).toBe(own);
    expect(await res.text()).toBe("busy, try later: upstream connect error");
  });

  it("FR-22 handle returns 503 with the page when the origin is down", async () => {
    for (const status of DOWN) {
      const res = await handle(get(HOST_A, "/kr/post"), originReturning(status), config);
      expect(res.status, `origin ${status}`).toBe(503);
      expect(res.headers.get("content-type")).toMatch(/^text\/html/);
      expect(await res.text()).toBe(pages.kr);
    }
    const thrown = await handle(
      get(HOST_A, "/"),
      async () => {
        throw new TypeError("network");
      },
      config,
    );
    expect(thrown.status).toBe(503);
    expect(await thrown.text()).toBe(pages.kr);
  });

  it("FR-53 pickLocale follows the locale prefixes of the config", async () => {
    const body = (path: string) => maintenanceResponse(get(HOST_A, path), projects.blog).text();
    expect(await body("/en/posts/hello")).toBe(pages.en);
    expect(await body("/kr/posts/hello")).toBe(pages.kr);
    expect(await body("/")).toBe(pages.kr);
    expect(await body("/en")).toBe(pages.kr);
  });

  it("FR-23 maintenanceResponse sets Retry-After and no-store", () => {
    for (const path of ["/", "/_next/app"]) {
      const res = maintenanceResponse(get(HOST_A, path), projects.blog);
      expect(res.status).toBe(503);
      expect(res.headers.get("retry-after")).toBe("60");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("FR-24 maintenanceResponse returns a bare 503 for non-page requests", async () => {
    const requests = [
      get(HOST_A, "/_next/static/chunk"),
      get(HOST_A, "/og/post"),
      get(HOST_A, "/posts/cover.png"),
      get(HOST_A, "/kr/posts/hello", { RSC: "1" }),
    ];
    for (const req of requests) {
      const res = maintenanceResponse(req, projects.blog);
      expect(res.status, req.url).toBe(503);
      expect(res.headers.get("content-type"), req.url).toMatch(/^text\/plain/);
      expect(await res.text(), req.url).toBe("");
    }
  });

  it("FR-25 handle passes responses outside the down list through", async () => {
    for (const status of [200, 301, 304, 404, 500, 503]) {
      const origin = new Response(status === 304 ? null : `body ${status}`, {
        status,
        headers: { "x-origin": String(status), ...(status === 301 ? { location: "/moved" } : {}) },
      });
      const res = await handle(get(HOST_A, "/kr/post"), async () => origin, config);
      expect(res, `origin ${status}`).toBe(origin);
      expect(res.status).toBe(status);
      expect(res.headers.get("x-origin")).toBe(String(status));
    }
  });

  it("FR-25 handle returns the origin response again once the origin answers", async () => {
    let up = false;
    const origin: typeof fetch = async () =>
      up ? new Response("post", { status: 200 }) : new Response(null, { status: 530 });
    expect((await handle(get(HOST_A, "/kr/post"), origin, config)).status).toBe(503);
    up = true;
    const res = await handle(get(HOST_A, "/kr/post"), origin, config);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("post");
  });
});
