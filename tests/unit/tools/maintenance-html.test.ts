import { describe, expect, it } from "vitest";
import { checkMaintenanceHtml } from "../../../tools/maintenance-html/check.ts";
import { loadPages } from "../maintenance/helpers.ts";

const page = (head: string, body = "") =>
  `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;

describe("maintenance HTML check", () => {
  it("FR-50 checkMaintenanceHtml reports external resources", () => {
    const bad = {
      script: page(`<script src="https://cdn.example.test/a.js"></script>`),
      font: page(`<style>@font-face { font-family: x; src: url("https://fonts.example.test/x.woff2"); }</style>`),
      stylesheet: page(`<link rel="stylesheet" href="/style.css">`),
      image: page("", `<img src="logo.png" alt="">`),
      import: page(`<style>@import "https://fonts.example.test/css";</style>`),
    };
    for (const [name, html] of Object.entries(bad)) {
      expect(checkMaintenanceHtml(html), name).toHaveLength(1);
    }
    const good = page(
      `<link rel="icon" href="data:,"><style>body { background: url(data:image/png;base64,AA==); }</style>`,
      `<a href="#main">skip</a><a href="">retry</a><img src="data:image/svg+xml,%3Csvg%3E%3C/svg%3E" alt="">`,
    );
    expect(checkMaintenanceHtml(good)).toEqual([]);
  });

  it("FR-50 the deployed maintenance pages load nothing external", () => {
    const pages = Object.entries(loadPages());
    expect(pages.length).toBeGreaterThan(0);
    for (const [locale, html] of pages) {
      expect(checkMaintenanceHtml(html), `pages/${locale}.html`).toEqual([]);
    }
  });
});
