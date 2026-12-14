// Crawlable answer pages for search and AI answer engines (AEO), generated at build time.
//
// The React app uses `#/` routes, which crawlers and language models cannot read. This builds plain
// HTML pages at real paths, in all six languages, from the same sources as the app: locale strings,
// findings, fix guides, references, glossary and FAQ. No JavaScript is needed to read them; a small
// self-hosted script (`/static/analytics.js`) counts visits like the app does (cookieless, Do Not Track).
//
// Pages: /learn/<topic>/, /about/, /privacy/, /fix/, /fix/<stack>/, /findings/, /findings/<ID>/,
// /glossary/, /glossary/<term>/, /faq/ — English at the root, other languages under /<lang>/.
// Also: /sitemap.xml (with hreflang alternates), /robots.txt.
import { buildLlms, type Registry } from "./llms";
import { FINDING_IDS, FINDINGS } from "../src/features/fix/findings";
import { GUIDES, GUIDE_GROUPS, type Guide } from "../src/features/fix/guides";
import { FAQ_IDS, TERMS } from "../src/features/content/glossary";
import { MCP_URL } from "../src/features/content/mcp-setup";
import type { IndexMonth } from "./index/aggregate.mjs";
import { INDEX_CSS, indexMarkdown, indexPages } from "./index-pages";

type Dict = { [key: string]: Dict | string };

export const LOCALES = ["en", "fr", "de", "es", "it", "nl"] as const;
export type Locale = (typeof LOCALES)[number];

export interface StaticInput {
  dicts: Record<Locale, Dict>;
  registry: Registry;
  site: { name: string; url: string; siteUrl: string; sourceUrl: string; releasesUrl: string; contactEmail?: string };
  version: string;
  /** Build date, YYYY-MM-DD: `dateModified` and sitemap `lastmod` for pages without a checked date. */
  today: string;
  analytics: { matomoUrl: string; matomoScript: string; matomoSiteId: string };
  /** Monthly PQC index data (data/index/YYYY-MM.json); no data, no index pages. */
  index?: IndexMonth[];
}

export interface StaticFile {
  path: string;
  content: string;
}

export interface Crumb {
  name: string;
  path: string;
}

export interface Page {
  /** Same across languages: links the hreflang alternates. */
  key: string;
  /** Path without the language prefix, with a trailing slash. */
  path: string;
  title: string;
  description: string;
  body: string;
  crumbs: Crumb[];
  related: { title: string; path: string }[];
  jsonLd: object[];
  updated: string;
  /** Matching markdown for language models (English only). */
  markdown?: string;
  /** The interactive page in the app, if any (hash route). */
  app?: string;
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Inline markdown: code, bold, links (http(s) or site-relative only). Input is escaped first. */
function inline(s: string): string {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`);
  // Bare URLs become links (not inside an existing tag attribute).
  out = out.replace(/(^|[\s(])(https:\/\/[^\s<)]+[^\s<).,;:])/g, (_, pre, u) => `${pre}<a href="${u}">${u}</a>`);
  return out;
}

/** The small markdown subset the llms pages use: headings, paragraphs, lists, quotes, code fences. */
export function mdToHtml(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      i++;
      out.push(`<pre${lang ? ` data-lang="${esc(lang)}"` : ""}><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,4}) (.*)$/.exec(line);
    if (h) {
      const level = Math.min(Math.max(h[1].length, 2), 4); // the page title is the only h1
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^[-*] /.test(line) || /^\d+\. /.test(line)) {
      const ordered = /^\d+\. /.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : /^[-*] /.test(lines[i]))) {
        items.push(`<li>${inline(lines[i].replace(/^([-*]|\d+\.) /, ""))}</li>`);
        i++;
      }
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    if (line.startsWith("> ")) {
      out.push(`<p class="lead">${inline(line.slice(2))}</p>`);
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4} |```|[-*] |\d+\. |> )/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("\n");
}

const CSS = `:root{--bg:#fafaf7;--fg:#1f2933;--muted:#52606d;--card:#fff;--border:#e4e7eb;--primary:#2457c5;--soft:#eef2f8;--high:#b42318;--medium:#b54708;--low:#475467}
@media (prefers-color-scheme:dark){:root{--bg:#111418;--fg:#e6e8eb;--muted:#a3adb8;--card:#181c21;--border:#2b3138;--primary:#7aa2f7;--soft:#1c2430;--high:#f97066;--medium:#fdb022;--low:#98a2b3}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--primary)}header,main,footer{max-width:46rem;margin:0 auto;padding:0 1rem}
header{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:space-between;padding-top:1rem;padding-bottom:1rem;border-bottom:1px solid var(--border)}
.brand{font-weight:600;color:var(--fg);text-decoration:none}nav{display:flex;flex-wrap:wrap;gap:.25rem .9rem;font-size:.9rem}nav a{text-decoration:none}
.crumbs{font-size:.85rem;color:var(--muted);margin:1.25rem 0 .25rem}.crumbs a{color:var(--muted)}
h1{font-size:1.9rem;line-height:1.25;margin:.25rem 0 .75rem}h2{font-size:1.3rem;margin:2rem 0 .5rem}h3{font-size:1.05rem;margin:1.5rem 0 .4rem}
.lead{font-size:1.1rem;color:var(--muted)}.meta{font-size:.85rem;color:var(--muted)}
code{font:.9em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:.05em .3em;border-radius:4px}
pre{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:.8rem;overflow-x:auto}pre code{background:none;padding:0}
.box{border:1px solid var(--border);background:var(--card);border-radius:12px;padding:1rem 1.1rem;margin:1rem 0}
.cta{border:1px dashed var(--primary);background:var(--soft);border-radius:12px;padding:1rem 1.1rem;margin:2rem 0}
.btn{display:inline-block;margin:.4rem .5rem 0 0;padding:.45rem .9rem;border-radius:8px;border:1px solid var(--primary);text-decoration:none;font-weight:500}.btn.primary{background:var(--primary);color:#fff}
.sev{display:inline-block;font-size:.75rem;font-weight:600;border-radius:999px;padding:.05rem .55rem;border:1px solid currentColor;margin-right:.4rem}
.sev-high{color:var(--high)}.sev-medium{color:var(--medium)}.sev-low,.sev-info{color:var(--low)}
dl dt{font-weight:600;margin-top:1rem}dl dd{margin:.2rem 0 0}ul.plain{list-style:none;padding:0}ul.plain li{margin:.35rem 0}
footer{border-top:1px solid var(--border);margin-top:3rem;padding-top:1rem;padding-bottom:2rem;font-size:.85rem;color:var(--muted)}footer a{color:var(--muted)}
.langs a{margin-right:.6rem}`;

export function buildStaticPages(input: StaticInput): StaticFile[] {
  const { dicts, registry, site, version, today } = input;
  const base = site.siteUrl.replace(/\/$/, "");
  const files: StaticFile[] = [];
  const pagesByLocale: Record<string, Page[]> = {};
  let indexFiles: StaticFile[] = [];

  for (const loc of LOCALES) {
    const d = dicts[loc];
    const get = (key: string, vars: Record<string, string> = {}): string => {
      let cur: Dict | string | undefined = d;
      for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
      if (typeof cur !== "string") throw new Error(`static pages: missing "${key}" in ${loc}`);
      let s = cur.replaceAll("{publisher}", site.name).replace(/^\{target\}/, "The service").replaceAll("{target}", "the service");
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
      return s;
    };
    const fmt = (iso: string) => new Intl.DateTimeFormat(loc, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
    const pages: Page[] = [];
    const home: Crumb = { name: get("static.home"), path: "/" };
    const fixRoot: Crumb = { name: get("learnMenu.fix"), path: "/fix/" };
    const findingsRoot: Crumb = { name: get("static.findings"), path: "/findings/" };
    const glossaryRoot: Crumb = { name: get("glossary.title"), path: "/glossary/" };
    const learnRoot: Crumb = { name: get("nav.learn"), path: "/learn/" };
    const sev = (s: string) => `<span class="sev sev-${s}">${esc(get(`fix.severity.${s}`))}</span>`;
    const stackTitle = (g: Guide) => get(g.protocol === "ssh" ? "static.stackTitleSsh" : "static.stackTitleTls", { name: g.name });
    const findingTitle = (id: string) => get(`finding.${id}.title`);
    const relatedRef = (r: string): { title: string; path: string } => {
      if (r.startsWith("fix:")) {
        const g = GUIDES.find((x) => x.id === r.slice(4))!;
        return { title: stackTitle(g), path: `/fix/${g.id}/` };
      }
      if (r.startsWith("finding:")) return { title: findingTitle(r.slice(8)), path: `/findings/${r.slice(8)}/` };
      return { title: get(`glossary.${r}.term`), path: `/glossary/${r}/` };
    };

    // ---- Learn pages, about and privacy, from the llms markdown in this language ----
    const llms = buildLlms({ en: d, registry, site, version, locale: loc });
    const learn: { slug: string; path: string; app: string; title: string; desc: string }[] = [
      { slug: "how-it-works", path: "/learn/how-it-works/", app: "/learn/how-it-works", title: get("learnMenu.howItWorks"), desc: get("learnMenu.howItWorksDesc") },
      { slug: "why-pqc", path: "/learn/why-pqc/", app: "/learn/why-pqc", title: get("learnMenu.whyPqc"), desc: get("learnMenu.whyPqcDesc") },
      { slug: "migration", path: "/learn/migration/", app: "/learn/migration", title: get("learnMenu.migration"), desc: get("learnMenu.migrationDesc") },
      { slug: "next-steps", path: "/learn/next-steps/", app: "/learn/next-steps", title: get("learnMenu.nextSteps"), desc: get("learnMenu.nextStepsDesc") },
      { slug: "scope", path: "/learn/scope/", app: "/learn/scope", title: get("learnMenu.scope"), desc: get("learnMenu.scopeDesc") },
      { slug: "ai", path: "/learn/ai/", app: "/learn/ai", title: get("learnMenu.ai"), desc: get("learnMenu.aiDesc") },
      { slug: "references", path: "/learn/references/", app: "/learn/references", title: get("learnMenu.references"), desc: get("learnMenu.referencesDesc") },
      { slug: "about", path: "/about/", app: "/about", title: get("about.title"), desc: get("about.p1").split(". ")[0] + "." },
      { slug: "privacy", path: "/privacy/", app: "/privacy", title: get("privacy.title"), desc: get("privacy.lead") },
    ];
    for (const l of learn) {
      const p = llms.pages.find((x) => x.slug === l.slug);
      if (!p) throw new Error(`static pages: no llms page ${l.slug}`);
      const inLearn = l.path.startsWith("/learn/");
      pages.push({
        key: `learn:${l.slug}`,
        path: l.path,
        title: l.title,
        description: l.desc,
        // The markdown opens with its own "# title" and "> summary"; the page template already shows them.
        body: mdToHtml(p.body.replace(/^# [^\n]*\n+(?:> [^\n]*\n+)?/, "")),
        crumbs: inLearn ? [home, learnRoot] : [home],
        related: [],
        jsonLd: [{ "@type": "TechArticle", headline: l.title, description: l.desc }],
        updated: today,
        markdown: `/llms/${l.slug}.md`,
        app: l.app,
      });
    }
    pages.push({
      key: "learn:index",
      path: "/learn/",
      title: get("learn.title"),
      description: get("learn.subtitle"),
      body: `<ul class="plain">${learn
        .filter((l) => l.path.startsWith("/learn/"))
        .concat([{ slug: "fix", path: "/fix/", app: "", title: get("learnMenu.fix"), desc: get("learnMenu.fixDesc") }, { slug: "faq", path: "/faq/", app: "", title: get("faqPage.title"), desc: get("faqPage.lead") }, { slug: "glossary", path: "/glossary/", app: "", title: get("glossary.title"), desc: get("glossary.lead") }])
        .map((l) => `<li><a href="${l.path}"><strong>${esc(l.title)}</strong></a><br><span class="meta">${esc(l.desc)}</span></li>`)
        .join("")}</ul>`,
      crumbs: [home],
      related: [],
      jsonLd: [{ "@type": "CollectionPage", name: get("learn.title") }],
      updated: today,
      app: "/learn",
    });

    // ---- Fix guides: index and one page per stack ----
    const latestCheck = GUIDES.map((g) => g.checked).sort().at(-1)!;
    const kxFindings = (protocol: "tls" | "ssh") => FINDING_IDS.filter((id) => FINDINGS[id].protocol === protocol && FINDINGS[id].fix);
    pages.push({
      key: "fix:index",
      path: "/fix/",
      title: get("learnMenu.fix"),
      description: get("fixPage.lead"),
      body: [
        `<h2>${esc(get("fixPage.modesTitle"))}</h2>`,
        `<p>${esc(get("fixPage.transition"))}</p><p>${esc(get("fixPage.require"))}</p><p class="meta">${esc(get("fixPage.check"))}</p>`,
        ...GUIDE_GROUPS.map(
          (grp) =>
            `<h2>${esc(get(`fix.group.${grp}`))}</h2><ul>${GUIDES.filter((g) => g.group === grp)
              .map((g) => `<li><a href="/fix/${g.id}/">${esc(g.name)}</a> <span class="meta">(${g.protocol.toUpperCase()})</span></li>`)
              .join("")}</ul>`,
        ),
        `<h2>${esc(get("fixPage.findingsTitle"))}</h2><p>${esc(get("fixPage.findingsLead"))}</p><ul>${FINDING_IDS.map((id) => `<li>${sev(FINDINGS[id].severity)}<a href="/findings/${id}/">${esc(findingTitle(id))}</a></li>`).join("")}</ul>`,
        `<p class="meta">${esc(get("fixPage.disclaimer"))}</p>`,
      ].join("\n"),
      crumbs: [home],
      related: [],
      jsonLd: [{ "@type": "CollectionPage", name: get("learnMenu.fix"), description: get("fixPage.lead") }],
      updated: latestCheck,
      markdown: "/llms/fix.md",
      app: "/learn/fix",
    });
    for (const g of GUIDES) {
      const title = stackTitle(g);
      const lead = get(g.protocol === "ssh" ? "static.stackLeadSsh" : "static.stackLeadTls", { name: g.name, date: fmt(g.checked) });
      const mode = (m: "transition" | "require") => {
        const st = g[m];
        const parts = [`<h2>${esc(get(`fix.mode.${m}`))}</h2>`];
        if (m === "require") parts.push(`<p class="meta">${esc(get(`fix.requireWarning.${g.protocol}`))}</p>`);
        if (!st) parts.push(`<p>${esc(get("fix.noRequire"))}</p>`);
        else {
          if (st.code) parts.push(`${st.file ? `<p class="meta"><code>${esc(st.file)}</code></p>` : ""}<pre><code>${esc(st.code)}</code></pre>`);
          if (st.note) parts.push(`<p>${esc(get(`guide.${g.id}.${m}`))}</p>`);
        }
        return parts.join("\n");
      };
      const steps = [get("static.step1", { needs: g.needs }), get("static.step2"), get("static.step3")];
      const siblings = GUIDES.filter((x) => x.group === g.group && x.id !== g.id).slice(0, 4);
      pages.push({
        key: `fix:${g.id}`,
        path: `/fix/${g.id}/`,
        title,
        description: lead,
        body: [
          `<h2>${esc(get("static.steps"))}</h2><ol>${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`,
          mode("transition"),
          mode("require"),
          `<p class="meta">${esc(get("fix.source"))}: <a href="${esc(g.source)}">${esc(g.source)}</a> · ${esc(get("fix.checked", { date: fmt(g.checked) }))}</p>`,
          `<h2>${esc(get("static.findings"))}</h2><ul>${kxFindings(g.protocol)
            .map((id) => `<li>${sev(FINDINGS[id].severity)}<a href="/findings/${id}/">${esc(findingTitle(id))}</a> <code>${id}</code></li>`)
            .join("")}</ul>`,
          `<p class="meta">${esc(get("fixPage.check"))}</p>`,
        ].join("\n"),
        crumbs: [home, fixRoot],
        related: siblings.map((x) => ({ title: stackTitle(x), path: `/fix/${x.id}/` })),
        jsonLd: [
          {
            "@type": "HowTo",
            name: title,
            description: lead,
            step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })),
            tool: g.name,
          },
        ],
        updated: g.checked,
        app: "/learn/fix",
      });
    }

    // ---- Findings: index and one page per identifier ----
    pages.push({
      key: "findings:index",
      path: "/findings/",
      title: get("static.findings"),
      description: get("static.findingsLead"),
      body: `<ul class="plain">${FINDING_IDS.map((id) => `<li>${sev(FINDINGS[id].severity)}<a href="/findings/${id}/"><strong>${esc(findingTitle(id))}</strong></a><br><code>${id}</code></li>`).join("")}</ul>`,
      crumbs: [home, fixRoot],
      related: [],
      jsonLd: [{ "@type": "CollectionPage", name: get("static.findings") }],
      updated: today,
    });
    for (const id of FINDING_IDS) {
      const f = FINDINGS[id];
      const stacks = GUIDES.filter((g) => g.protocol === f.protocol);
      const fix = f.fix
        ? `<p>${esc(get("static.findingFixConfig"))}</p><ul>${stacks.map((g) => `<li><a href="/fix/${g.id}/">${esc(g.name)}</a></li>`).join("")}</ul>`
        : `<p>${esc(get("static.findingNoConfig"))}</p>`;
      const terms = TERMS.filter((t) => t.related.includes(`finding:${id}`));
      pages.push({
        key: `finding:${id}`,
        path: `/findings/${id}/`,
        title: `${findingTitle(id)} (${id})`,
        description: get(`finding.${id}.body`).split(". ")[0] + ".",
        body: [
          `<p>${sev(f.severity)}<code>${id}</code> · ${f.protocol.toUpperCase()}</p>`,
          `<p>${esc(get(`finding.${id}.body`))}</p>`,
          f.source ? `<p class="meta">${esc(get("static.source"))}: <a href="${esc(f.source)}">${esc(get(`finding.${id}.source`))}</a></p>` : "",
          `<h2>${esc(get("static.findingFix"))}</h2>`,
          fix,
        ].join("\n"),
        crumbs: [home, fixRoot, findingsRoot],
        related: terms.map((t) => relatedRef(t.id)),
        jsonLd: [{ "@type": "TechArticle", headline: `${findingTitle(id)} (${id})`, description: get(`finding.${id}.body`), identifier: id }],
        updated: today,
        app: "/learn/fix",
      });
    }

    // ---- Glossary ----
    const termSet = { "@type": "DefinedTermSet", "@id": `${base}/glossary/#set`, name: get("glossary.title") };
    pages.push({
      key: "glossary:index",
      path: "/glossary/",
      title: get("glossary.title"),
      description: get("glossary.lead"),
      body: `<dl>${TERMS.map((t) => `<dt><a href="/glossary/${t.id}/">${esc(get(`glossary.${t.id}.term`))}</a></dt><dd>${esc(get(`glossary.${t.id}.def`))}</dd>`).join("")}</dl>`,
      crumbs: [home, learnRoot],
      related: [],
      jsonLd: [{ ...termSet, hasDefinedTerm: TERMS.map((t) => ({ "@type": "DefinedTerm", name: get(`glossary.${t.id}.term`), description: get(`glossary.${t.id}.def`), url: `${base}${loc === "en" ? "" : `/${loc}`}/glossary/${t.id}/` })) }],
      updated: today,
    });
    for (const t of TERMS) {
      const term = get(`glossary.${t.id}.term`);
      pages.push({
        key: `glossary:${t.id}`,
        path: `/glossary/${t.id}/`,
        title: term,
        description: get(`glossary.${t.id}.def`),
        body: `<p>${esc(get(`glossary.${t.id}.def`))}</p><p class="meta">${esc(get("static.source"))}: <a href="${esc(t.source)}">${esc(t.source)}</a></p>`,
        crumbs: [home, learnRoot, glossaryRoot],
        related: t.related.map(relatedRef),
        jsonLd: [{ "@type": "DefinedTerm", name: term, description: get(`glossary.${t.id}.def`), inDefinedTermSet: termSet["@id"] }],
        updated: today,
      });
    }

    // ---- FAQ ----
    pages.push({
      key: "faq",
      path: "/faq/",
      title: get("faqPage.title"),
      description: get("faqPage.lead"),
      body: FAQ_IDS.map((q) => `<h2 id="${q}">${esc(get(`faq.${q}.q`))}</h2><p>${inline(get(`faq.${q}.a`))}</p>`).join("\n"),
      crumbs: [home, learnRoot],
      related: [
        { title: get("learnMenu.fix"), path: "/fix/" },
        { title: get("glossary.title"), path: "/glossary/" },
        { title: get("learnMenu.ai"), path: "/learn/ai/" },
      ],
      jsonLd: [
        {
          "@type": "FAQPage",
          mainEntity: FAQ_IDS.map((q) => ({ "@type": "Question", name: get(`faq.${q}.q`), acceptedAnswer: { "@type": "Answer", text: get(`faq.${q}.a`) } })),
        },
      ],
      updated: today,
    });

    // ---- Monthly PQC index (only when data/index has data) ----
    const ix = indexPages({ email: site.contactEmail, loc, get, months: input.index ?? [], base, home, prefix: loc === "en" ? "" : `/${loc}` });
    pages.push(...ix.pages);
    if (loc === "en") indexFiles = ix.files;
    pagesByLocale[loc] = pages;
  }

  // ---- Render ----
  const prefix = (loc: Locale) => (loc === "en" ? "" : `/${loc}`);
  const abs = (loc: Locale, path: string) => `${base}${prefix(loc)}${path}`;
  const nativeName = (loc: Locale) => String((dicts[loc].meta as Dict).nativeName);
  const org = { "@type": "Organization", "@id": `${base}/#org`, name: site.name, url: site.url };
  const app = {
    "@type": "WebApplication",
    "@id": `${base}/#app`,
    name: "checkmypqc.com",
    url: `${base}/`,
    applicationCategory: "SecurityApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    publisher: { "@id": `${base}/#org` },
  };

  for (const loc of LOCALES) {
    const d = dicts[loc];
    const get = (key: string, vars: Record<string, string> = {}): string => {
      let cur: Dict | string | undefined = d;
      for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
      let s = String(cur ?? key).replaceAll("{publisher}", site.name);
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
      return s;
    };
    const fmt = (iso: string) => new Intl.DateTimeFormat(loc, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
    const link = (path: string) => `${prefix(loc)}${path}`;
    for (const p of pagesByLocale[loc]) {
      const url = abs(loc, p.path);
      const alternates = LOCALES.map((l) => `<link rel="alternate" hreflang="${l}" href="${abs(l, p.path)}">`).join("") + `<link rel="alternate" hreflang="x-default" href="${abs("en", p.path)}">`;
      const crumbsLd = {
        "@type": "BreadcrumbList",
        itemListElement: [...p.crumbs, { name: p.title, path: p.path }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(loc, c.path) })),
      };
      const graph = {
        "@context": "https://schema.org",
        "@graph": [
          org,
          app,
          { "@type": "WebSite", "@id": `${base}/#site`, url: `${base}/`, name: "checkmypqc.com", publisher: { "@id": `${base}/#org` }, inLanguage: LOCALES },
          ...p.jsonLd.map((x) => ({ ...x, url, inLanguage: loc, dateModified: p.updated, publisher: { "@id": `${base}/#org` }, author: { "@id": `${base}/#org` } })),
          crumbsLd,
        ],
      };
      const ld = JSON.stringify(graph).replaceAll("<", "\\u003c");
      const nav = [
        [get("nav.check"), "/"],
        [get("learnMenu.fix"), link("/fix/")],
        [get("static.faq"), link("/faq/")],
        [get("glossary.title"), link("/glossary/")],
        [get("learnMenu.ai"), link("/learn/ai/")],
        ...(indexFiles.length ? [[get("index.navLabel"), link("/index/")]] : []),
      ]
        .map(([t, h]) => `<a href="${h}">${esc(t)}</a>`)
        .join("");
      const crumbs = `<p class="crumbs">${p.crumbs.map((c) => `<a href="${link(c.path)}">${esc(c.name)}</a> › `).join("")}${esc(p.title)}</p>`;
      const related = p.related.length
        ? `<h2>${esc(get("static.related"))}</h2><ul>${p.related.map((r) => `<li><a href="${link(r.path)}">${esc(r.title)}</a></li>`).join("")}</ul>`
        : "";
      const html = `<!doctype html>
<html lang="${loc}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(p.title)} · checkmypqc.com</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
${alternates}
${p.markdown && loc === "en" ? `<link rel="alternate" type="text/markdown" href="${p.markdown}">` : ""}
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<meta property="og:type" content="article">
<meta property="og:site_name" content="checkmypqc.com">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${loc}">
<meta property="og:image" content="${base}/og.png">
<meta name="twitter:card" content="summary">
<style>${CSS}${INDEX_CSS}</style>
<script type="application/ld+json">${ld}</script>
<script src="/static/analytics.js" defer></script>
</head>
<body>
<header><a class="brand" href="/">checkmypqc.com</a><nav>${nav}</nav></header>
<main>
${crumbs}
<article>
<h1>${esc(p.title)}</h1>
<p class="lead">${esc(p.description)}</p>
${p.body}
<p class="meta">${esc(get("static.updated", { date: fmt(p.updated) }))}${p.app ? ` · <a href="/#${p.app}">${esc(get("static.interactive"))}</a>` : ""}</p>
</article>
${related}
<section class="box"><h2 style="margin-top:0">${esc(get("static.checkTitle"))}</h2><p>${esc(get("static.checkBody"))}</p><a class="btn primary" href="/">${esc(get("static.checkAction"))}</a><p class="meta">${inline(get("static.mcpLine"))}</p></section>
<aside class="cta"><strong>${esc(get("cta.title"))}</strong><p>${esc(get("cta.body"))}</p><a class="btn" data-cta="updates" href="/#/updates">${esc(get("cta.updates"))}</a><a class="btn primary" data-cta="advisory" href="/#/contact">${esc(get("cta.advisory"))}</a></aside>
</main>
<footer>
<p class="langs">${esc(get("static.language"))}: ${LOCALES.map((l) => (l === loc ? `<strong>${esc(nativeName(l))}</strong>` : `<a href="${abs(l, p.path).replace(base, "")}" hreflang="${l}" lang="${l}">${esc(nativeName(l))}</a>`)).join(" ")}</p>
<p><a href="${link("/about/")}">${esc(get("footer.about"))}</a> · <a href="${link("/privacy/")}">${esc(get("footer.privacy"))}</a> · <a href="/#/contact">${esc(get("footer.contact"))}</a> · <a href="/#/updates">${esc(get("footer.updates"))}</a> · <a href="${site.sourceUrl}">GitHub</a></p>
<p>${esc(get("footer.initiative", { publisher: site.name }))} · ${esc(get("footer.openSource"))} · v${esc(version)}</p>
</footer>
</body>
</html>
`;
      files.push({ path: `${prefix(loc).slice(1)}${prefix(loc) ? "/" : ""}${p.path.slice(1)}index.html`, content: html });
    }
  }

  // ---- PQC index data files (JSON, CSV) and the markdown summary for language models ----
  files.push(...indexFiles);
  if (indexFiles.length) {
    const en = dicts.en;
    const getEn = (key: string, vars: Record<string, string> = {}): string => {
      let cur: Dict | string | undefined = en;
      for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
      let s = String(cur ?? key);
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
      return s;
    };
    files.push({ path: "llms/pqc-index.md", content: indexMarkdown({ en: getEn, months: input.index ?? [], base }) });
  }

  // ---- sitemap.xml: every page in every language, with hreflang alternates ----
  const keys = pagesByLocale.en;
  const urls = keys
    .map((p) =>
      LOCALES.map(
        (loc) =>
          `<url><loc>${abs(loc, p.path)}</loc><lastmod>${p.updated}</lastmod>${LOCALES.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${abs(l, p.path)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${abs("en", p.path)}"/></url>`,
      ).join("\n"),
    )
    .join("\n");
  files.push({
    path: "sitemap.xml",
    content: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n<url><loc>${base}/</loc><lastmod>${today}</lastmod></url>\n${urls}\n</urlset>\n`,
  });

  // ---- robots.txt: everyone welcome, AI crawlers and assistants named explicitly ----
  const ai = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "Applebot", "Bingbot", "Googlebot", "DuckAssistBot", "MistralAI-User", "Meta-ExternalFetcher"];
  files.push({
    path: "robots.txt",
    content: `# checkmypqc.com welcomes search engines and AI assistants.\n# Plain-text versions for language models: ${base}/llms.txt — MCP server: ${MCP_URL}\n\n${ai.map((a) => `User-agent: ${a}`).join("\n")}\nAllow: /\n\nUser-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`,
  });

  // ---- Self-hosted analytics loader for the static pages (same rules as the app) ----
  const a = input.analytics;
  if (a.matomoUrl) {
    files.push({
      path: "static/analytics.js",
      content: `// Visit statistics for the static pages: Matomo, cookieless, Do Not Track respected, page path only.
(function () {
  if (navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
  var paq = (window._paq = window._paq || []);
  paq.push(["disableCookies"]);
  paq.push(["setDoNotTrack", true]);
  paq.push(["setCustomUrl", location.origin + location.pathname]);
  paq.push(["trackPageView"]);
  paq.push(["enableLinkTracking"]);
  paq.push(["setTrackerUrl", ${JSON.stringify(a.matomoUrl.replace(/\/?$/, "/") + "matomo.php")}]);
  paq.push(["setSiteId", ${JSON.stringify(a.matomoSiteId)}]);
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-cta]") : null;
    if (el) window._paq.push(["trackEvent", "CTA", el.getAttribute("data-cta")]);
  });
  var g = document.createElement("script");
  g.async = true;
  g.src = ${JSON.stringify(a.matomoScript)};
  g.referrerPolicy = "no-referrer";
  document.head.appendChild(g);
})();
`,
    });
  }
  return files;
}
