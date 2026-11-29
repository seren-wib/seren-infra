// FR-50: a maintenance page must load nothing from outside the document.
// Allowed targets are `data:` URLs, in-document fragments (`#...`) and the empty URL (`href=""`).

const ATTRIBUTE = /\s(src|href|srcset|poster|action|formaction|background|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
const CSS_IMPORT = /@import\s+(?:"([^"]*)"|'([^']*)')/gi;

function allowed(target: string): boolean {
  const value = target.trim();
  return value === "" || value.startsWith("#") || /^data:/i.test(value);
}

/** Returns one line per external target, `<where> <target>`. Empty means the page is self-contained. */
export function checkMaintenanceHtml(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(ATTRIBUTE)) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    const targets = name === "srcset" ? value.split(",").map((part) => part.trim().split(/\s+/)[0] ?? "") : [value];
    for (const target of targets) if (!allowed(target)) found.add(`${name}= ${target}`);
  }
  for (const m of html.matchAll(CSS_URL)) {
    const target = m[1] ?? m[2] ?? m[3] ?? "";
    if (!allowed(target)) found.add(`url() ${target}`);
  }
  for (const m of html.matchAll(CSS_IMPORT)) {
    const target = m[1] ?? m[2] ?? "";
    if (!allowed(target)) found.add(`@import ${target}`);
  }
  return [...found];
}
