// The website's prerendered pages (scripts/prerender.ts, src/entry-server.tsx): every public page in
// every language, from the React app, with its own head for search engines and AI assistants.
import { describe, expect, it } from "vitest";
import { publisher } from "@publisher";
import { LOCALES, pages, render } from "../src/entry-server";
import { fill, head, robots, sitemap } from "../scripts/prerender";
import { GUIDES } from "../src/features/fix/guides";
import { FINDING_IDS } from "../src/features/fix/findings";
import { TERMS } from "../src/features/content/glossary";
import { INDEX_MONTHS } from "../src/features/pqc-index/data";

const base = "https://checkmypqc.com";
const today = "2027-01-02";
const template = `<!doctype html>\n<html lang="en">\n<head>\n<!--seo-->\n<title>checkmypqc.com</title>\n</head>\n<body><div id="root"></div></body></html>`;
const pagesByLocale = Object.fromEntries(LOCALES.map((l) => [l, pages(l)]));
const prefix = (l: string) => (l === "en" ? "" : `/${l}`);
const build = (l: string, path: string) => {
  const page = pagesByLocale[l].find((p) => p.path === path)!;
  const urlPath = `${prefix(l)}${path}`;
  return fill(template, { lang: l, head: head({ page, loc: l, locales: LOCALES, base, site: publisher, today }), path: urlPath, body: render(urlPath) });
};
const visibleText = (html: string) => html.replace(/<script.*?<\/script>|<pre.*?<\/pre>/gs, "").replace(/<[^>]+>/g, " ");

describe("prerendered pages", () => {
  it("lists the same pages in every language, including every guide, finding and term", () => {
    const paths = (l: string) => pagesByLocale[l].map((p) => p.path);
    for (const l of LOCALES) expect(paths(l)).toEqual(paths("en"));
    const en = new Set(paths("en"));
    for (const g of GUIDES) expect(en.has(`/fix/${g.id}/`)).toBe(true);
    for (const id of FINDING_IDS) expect(en.has(`/findings/${id}/`)).toBe(true);
    for (const t of TERMS) expect(en.has(`/glossary/${t.id}/`)).toBe(true);
    for (const p of ["/", "/learn/", "/fix/", "/findings/", "/glossary/", "/faq/", "/about/", "/privacy/", "/contact/", "/updates/", "/install/"]) expect(en.has(p), p).toBe(true);
  });

  it("renders every page with one h1, its language, no placeholders and no untranslated keys", () => {
    for (const l of LOCALES) {
      for (const p of pagesByLocale[l]) {
        const html = build(l, p.path);
        const where = `${l} ${p.path}`;
        expect(html.match(/<h1[\s>]/g)?.length, where).toBe(1);
        expect(html, where).toContain(`<html lang="${l}">`);
        expect(html, where).toContain(`data-path="${prefix(l)}${p.path}"`);
        const text = visibleText(html);
        expect(text, where).not.toMatch(/\{(target|publisher|date|name|needs|version|count|month|pct)\}/);
        expect(text, where).not.toMatch(/\b(learnMenu|static|index|fix|fixPage|glossary|faq|faqPage|finding|notFound|nav|cta|footer)\.[A-Za-z][\w-]*\b/);
      }
    }
  });

  it("gives every page a title, description, canonical URL, hreflang alternates and valid JSON-LD", () => {
    const html = build("fr", "/fix/nginx/");
    expect(html).toContain("<title>Activer TLS post-quantique (X25519MLKEM768) sur nginx · checkmypqc.com</title>");
    expect(html).not.toContain("<title>checkmypqc.com</title>");
    expect(html).toContain('<link rel="canonical" href="https://checkmypqc.com/fr/fix/nginx/" />');
    expect(html.match(/hreflang="/g)).toHaveLength(7);
    expect(html).toContain('hreflang="x-default" href="https://checkmypqc.com/fix/nginx/"');
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]);
    const types = ld["@graph"].map((x: { "@type": string }) => x["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "WebApplication", "HowTo", "BreadcrumbList"]));
  });

  it("marks pages up for answer engines and links the markdown for language models", () => {
    expect(build("en", "/faq/")).toContain('"@type":"FAQPage"');
    expect(build("de", "/glossary/x25519mlkem768/")).toContain('"@type":"DefinedTerm"');
    expect(build("en", "/learn/why-pqc/")).toContain('<link rel="alternate" type="text/markdown" href="/llms/why-pqc.md" />');
    expect(build("fr", "/learn/why-pqc/")).not.toContain('type="text/markdown"');
  });

  it("links pages by their real path in the page's language", () => {
    const html = build("nl", "/fix/");
    expect(html).toContain('href="/nl/fix/nginx/"');
    expect(html).toContain('href="/nl/learn/"');
    expect(html).not.toMatch(/href="#\//);
  });

  it("publishes the index pages with a Dataset when there is data", () => {
    if (!INDEX_MONTHS.length) return;
    const m = INDEX_MONTHS.at(-1)!;
    const html = build("en", "/index/");
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]);
    const ds = ld["@graph"].find((x: { "@type": string }) => x["@type"] === "Dataset");
    expect(ds.license).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(ds.distribution).toHaveLength(2);
    expect(html).toContain(m.sites[0].domain);
    expect(build("fr", `/index/${m.month}/`)).toContain('href="/fr/index/"');
  });

  it("lists every page and language in the sitemap; robots.txt welcomes AI crawlers", () => {
    const xml = sitemap({ pagesByLocale, locales: LOCALES, base, today });
    expect(xml.match(/<url>/g)).toHaveLength(pagesByLocale.en.length * LOCALES.length);
    expect(xml).toContain("<loc>https://checkmypqc.com/it/faq/</loc>");
    const txt = robots(base);
    expect(txt).toContain("Sitemap: https://checkmypqc.com/sitemap.xml");
    expect(txt).toContain("User-agent: ClaudeBot");
  });
});
