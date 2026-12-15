// Prerendering for the website: one HTML file per public page and language, rendered from the React app
// itself (src/entry-server.tsx), so people, search engines and AI assistants all get the same light
// pages. Each file carries its own <head>: title, description, canonical URL, hreflang alternates,
// Open Graph, the matching markdown for language models and schema.org JSON-LD. Also writes sitemap.xml
// and robots.txt. Called by the website build (vite.config.ts) after the client bundle is written.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { PageMeta } from "../src/features/seo/pages";
import { MCP_URL } from "../src/features/content/mcp-setup";

export interface SsrModule {
  LOCALES: string[];
  pages(locale: string): PageMeta[];
  render(urlPath: string): string;
}

export interface PrerenderInput {
  ssr: SsrModule;
  /** dist/site: holds index.html (the template) and receives the pages. */
  outDir: string;
  site: { name: string; url: string; siteUrl: string };
  /** YYYY-MM-DD, for pages without a checked date. */
  today: string;
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Language prefix of a URL: none for English. */
const prefix = (loc: string) => (loc === "en" ? "" : `/${loc}`);

export function head(a: { page: PageMeta; loc: string; locales: string[]; base: string; site: PrerenderInput["site"]; today: string }): string {
  const { page: p, loc, locales, base, site, today } = a;
  const abs = (l: string, path: string) => `${base}${prefix(l)}${path}`;
  const url = abs(loc, p.path);
  const isHome = p.path === "/";
  const title = isHome ? p.title : `${p.title} · checkmypqc.com`;
  const org = { "@type": "Organization", "@id": `${base}/#org`, name: site.name, url: site.url };
  const webApp = {
    "@type": "WebApplication",
    "@id": `${base}/#app`,
    name: "checkmypqc.com",
    url: `${base}/`,
    description: "Check whether a website or SSH server uses post-quantum cryptography, with a live handshake, and how to fix it.",
    applicationCategory: "SecurityApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    publisher: { "@id": `${base}/#org` },
  };
  const crumbs = p.crumbs.length
    ? [{ "@type": "BreadcrumbList", itemListElement: [...p.crumbs, { name: p.title, path: p.path }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(loc, c.path) })) }]
    : [];
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      org,
      webApp,
      { "@type": "WebSite", "@id": `${base}/#site`, url: `${base}/`, name: "checkmypqc.com", publisher: { "@id": `${base}/#org` }, inLanguage: locales },
      ...p.jsonLd.map((x) => ({ ...x, url, inLanguage: loc, dateModified: p.updated ?? today, publisher: { "@id": `${base}/#org` }, author: { "@id": `${base}/#org` } })),
      ...crumbs,
    ],
  };
  const ld = JSON.stringify(graph).replaceAll("<", "\\u003c");
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...locales.map((l) => `<link rel="alternate" hreflang="${l}" href="${abs(l, p.path)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${abs("en", p.path)}" />`,
    ...(p.markdown && loc === "en" ? [`<link rel="alternate" type="text/markdown" href="${p.markdown}" />`] : []),
    `<meta property="og:type" content="${isHome ? "website" : "article"}" />`,
    `<meta property="og:site_name" content="checkmypqc.com" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:locale" content="${loc}" />`,
    `<meta property="og:image" content="${base}/og.png" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<script type="application/ld+json">${ld}</script>`,
  ].join("\n    ");
}

/** Put one page into the template: language, head and the rendered body. */
export function fill(template: string, a: { lang: string; head: string; path: string; body: string }): string {
  if (!template.includes("<!--seo-->") || !template.includes('<div id="root"></div>')) throw new Error("prerender: template lacks <!--seo--> or the root element");
  return template
    .replace(/<html lang="[^"]*">/, `<html lang="${a.lang}">`)
    .replace(/<title>[^<]*<\/title>\s*/, "")
    .replace("<!--seo-->", a.head)
    .replace('<div id="root"></div>', `<div id="root" data-path="${a.path}">${a.body}</div>`);
}

export function sitemap(a: { pagesByLocale: Record<string, PageMeta[]>; locales: string[]; base: string; today: string }): string {
  const { locales, base, today } = a;
  const abs = (l: string, path: string) => `${base}${prefix(l)}${path}`;
  const alt = (path: string) => locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${abs(l, path)}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${abs("en", path)}"/>`;
  const urls = a.pagesByLocale.en.map((p) => locales.map((l) => `<url><loc>${abs(l, p.path)}</loc><lastmod>${p.updated ?? today}</lastmod>${alt(p.path)}</url>`).join("\n")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}

/** Everyone welcome; AI crawlers and assistants named explicitly. */
export function robots(base: string): string {
  const ai = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "Applebot", "Bingbot", "Googlebot", "DuckAssistBot", "MistralAI-User", "Meta-ExternalFetcher"];
  return `# checkmypqc.com welcomes search engines and AI assistants.\n# Plain-text versions for language models: ${base}/llms.txt — MCP server: ${MCP_URL}\n\n${ai.map((x) => `User-agent: ${x}`).join("\n")}\nAllow: /\n\nUser-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`;
}

export function prerender({ ssr, outDir, site, today }: PrerenderInput): { pages: number } {
  const base = site.siteUrl.replace(/\/$/, "");
  const template = readFileSync(join(outDir, "index.html"), "utf8");
  const locales = ssr.LOCALES;
  const pagesByLocale: Record<string, PageMeta[]> = {};
  let count = 0;
  for (const loc of locales) {
    const pages = ssr.pages(loc);
    pagesByLocale[loc] = pages;
    for (const page of pages) {
      const urlPath = `${prefix(loc)}${page.path}`;
      const html = fill(template, { lang: loc, head: head({ page, loc, locales, base, site, today }), path: urlPath, body: ssr.render(urlPath) });
      const file = join(outDir, urlPath.slice(1), "index.html");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, html);
      count++;
    }
  }
  // Every language must list the same pages, so hreflang alternates always exist.
  const keys = (l: string) => pagesByLocale[l].map((p) => p.path).join("|");
  for (const l of locales) if (keys(l) !== keys("en")) throw new Error(`prerender: ${l} pages differ from en`);
  writeFileSync(join(outDir, "sitemap.xml"), sitemap({ pagesByLocale, locales, base, today }));
  writeFileSync(join(outDir, "robots.txt"), robots(base));
  return { pages: count };
}
