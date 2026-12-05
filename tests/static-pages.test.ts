import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publisher } from "@publisher";
import type { Registry } from "../scripts/llms";
import { buildStaticPages, LOCALES, mdToHtml } from "../scripts/static-pages";
import { GUIDES } from "../src/features/fix/guides";
import { FINDING_IDS } from "../src/features/fix/findings";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const dicts = Object.fromEntries(LOCALES.map((l) => [l, read(`../src/i18n/locales/${l}.json`)]));
const files = buildStaticPages({
  dicts: dicts as never,
  registry: read("../engine/registry/registry.v2.json") as Registry,
  site: publisher,
  version: "0.0.0-test",
  today: "2026-12-05",
  analytics: publisher.analytics,
});
const pages = files.filter((f) => f.path.endsWith("index.html"));
const byPath = new Map(files.map((f) => [f.path, f.content]));

describe("static answer pages", () => {
  it("builds the same pages in every language", () => {
    const perLocale = pages.length / LOCALES.length;
    expect(Number.isInteger(perLocale)).toBe(true);
    for (const l of LOCALES.slice(1)) expect(pages.filter((p) => p.path.startsWith(`${l}/`)).length).toBe(perLocale);
    for (const g of GUIDES) expect(byPath.has(`fix/${g.id}/index.html`) && byPath.has(`fr/fix/${g.id}/index.html`)).toBe(true);
    for (const id of FINDING_IDS) expect(byPath.has(`nl/findings/${id}/index.html`)).toBe(true);
  });

  it("gives every page one h1, a canonical URL, hreflang alternates and valid JSON-LD, with no placeholders", () => {
    for (const p of pages) {
      const html = p.content;
      expect(html.match(/<h1>/g)?.length, p.path).toBe(1);
      expect(html).toContain('<link rel="canonical" href="https://checkmypqc.com/');
      expect(html.match(/hreflang="/g)!.length).toBeGreaterThanOrEqual(7);
      const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1];
      expect(() => JSON.parse(ld)).not.toThrow();
      const visible = html.replace(/<script.*?<\/script>|<style.*?<\/style>|<pre.*?<\/pre>/gs, "");
      expect(visible, p.path).not.toMatch(/\{(target|publisher|date|name|needs|version)\}/);
    }
  });

  it("marks the FAQ and stack pages up for answer engines", () => {
    expect(byPath.get("faq/index.html")).toContain('"@type":"FAQPage"');
    expect(byPath.get("fix/nginx/index.html")).toContain('"@type":"HowTo"');
    expect(byPath.get("de/glossary/x25519mlkem768/index.html")).toContain('"@type":"DefinedTerm"');
  });

  it("lists every page in the sitemap and points robots.txt to it", () => {
    const sitemap = byPath.get("sitemap.xml")!;
    expect(sitemap.match(/<url>/g)!.length).toBe(pages.length + 1);
    expect(byPath.get("robots.txt")).toContain("Sitemap: https://checkmypqc.com/sitemap.xml");
    expect(byPath.get("robots.txt")).toContain("User-agent: ClaudeBot");
  });

  it("escapes HTML in markdown and only links http(s) or site paths", () => {
    expect(mdToHtml("<script>x</script> [a](javascript:alert(1)) [b](https://x.test)")).toBe(
      '<p>&lt;script&gt;x&lt;/script&gt; [a](javascript:alert(1)) <a href="https://x.test">b</a></p>',
    );
  });
});
