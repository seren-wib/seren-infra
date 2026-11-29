import { describe, expect, it } from "vitest";
import { loadPages } from "./helpers.ts";

const pages = loadPages();
const TEXT = {
  kr: { lang: "ko", lines: ["서버 점검 중이에요", "잠시 뒤 다시 와 주세요"], retry: "다시 시도" },
  en: { lang: "en", lines: ["The server is under maintenance", "Please come back in a little while"], retry: "Try again" },
};

describe("maintenance pages", () => {
  it("FR-52 the maintenance pages show the message and a retry link", () => {
    for (const [locale, want] of Object.entries(TEXT)) {
      const html = pages[locale];
      expect(html, `pages/${locale}.html`).toBeDefined();
      expect(html).toMatch(new RegExp(`<html[^>]*\\slang="${want.lang}"`));
      for (const line of want.lines) expect(html).toContain(line);
      expect(html).toMatch(new RegExp(`<a\\s[^>]*href=""[^>]*>\\s*${want.retry}\\s*</a>`));
      expect(html).not.toMatch(/<script/i);
    }
  });
});
