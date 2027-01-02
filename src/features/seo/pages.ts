// Every public page of the website, with what search engines and AI assistants read about it: title,
// description, breadcrumbs, related pages, structured data (JSON-LD) and dates. One list, used by:
// - the React app (breadcrumbs, related links, "updated" line: src/features/seo/PageFrame.tsx);
// - the build (scripts/prerender.ts): one HTML file per page and language, the <head>, sitemap.xml.
// Paths are language-neutral, with a trailing slash; English is at the root, other languages under /<lang>/.
import { publisher } from "@publisher";
import { FINDING_IDS } from "@/features/fix/findings";
import { GUIDES, type Guide } from "@/features/fix/guides";
import { FAQ_IDS, TERMS } from "@/features/content/glossary";
import { INDEX_MONTHS, monthLabel, TRANCO, LICENSE, indexHeadline } from "@/features/pqc-index/data";

type Get = (key: string, vars?: Record<string, string | number>) => string;

export interface Crumb {
  name: string;
  path: string;
}

export interface PageMeta {
  /** Language-neutral path with a trailing slash ("/fix/nginx/"). */
  path: string;
  title: string;
  description: string;
  crumbs: Crumb[];
  related: Crumb[];
  /** schema.org nodes for this page (the site-wide Organization, WebSite and app are added by the build). */
  jsonLd: object[];
  /** YYYY-MM-DD; undefined means the build date. */
  updated?: string;
  /** Matching markdown for language models (English pages only). */
  markdown?: string;
  /** Show breadcrumbs, related links and the "check your site" box (content pages). */
  frame: boolean;
}

export function stackTitle(get: Get, g: Guide): string {
  return get(g.protocol === "ssh" ? "static.stackTitleSsh" : "static.stackTitleTls", { name: g.name });
}

/** All public pages in one language. `get` is the i18n `t` of that language. */
export function sitePages(get: Get, locale: string): PageMeta[] {
  const base = publisher.siteUrl.replace(/\/$/, "");
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  const home: Crumb = { name: get("static.home"), path: "/" };
  const learnRoot: Crumb = { name: get("nav.learn"), path: "/learn/" };
  const fixRoot: Crumb = { name: get("learnMenu.fix"), path: "/fix/" };
  const findingsRoot: Crumb = { name: get("static.findings"), path: "/findings/" };
  const glossaryRoot: Crumb = { name: get("glossary.title"), path: "/glossary/" };
  const findingTitle = (id: string) => get(`finding.${id}.title`);
  const firstSentence = (s: string) => (s.includes(". ") ? s.split(". ")[0] + "." : s);
  const relatedRef = (r: string): Crumb => {
    if (r.startsWith("fix:")) {
      const g = GUIDES.find((x) => x.id === r.slice(4))!;
      return { name: stackTitle(get, g), path: `/fix/${g.id}/` };
    }
    if (r.startsWith("finding:")) return { name: findingTitle(r.slice(8)), path: `/findings/${r.slice(8)}/` };
    return { name: get(`glossary.${r}.term`), path: `/glossary/${r}/` };
  };
  const article = (headline: string, description: string, extra: object = {}) => [{ "@type": "TechArticle", headline, description, ...extra }];
  const pages: PageMeta[] = [];

  // ---- Home: the checker ----
  pages.push({
    path: "/",
    title: `${get("app.name")}: ${get("check.title").replace(/\.$/, "")}`,
    description: get("check.subtitle"),
    crumbs: [],
    related: [],
    jsonLd: [],
    frame: false,
  });

  // ---- Learn ----
  const learn: { slug: string; key: string; md?: string }[] = [
    { slug: "how-it-works", key: "howItWorks", md: "how-it-works" },
    { slug: "why-pqc", key: "whyPqc", md: "why-pqc" },
    { slug: "timeline", key: "migration", md: "timeline" },
    { slug: "next-steps", key: "nextSteps", md: "next-steps" },
    { slug: "scope", key: "scope", md: "scope" },
    { slug: "ai", key: "ai", md: "ai" },
    { slug: "references", key: "references", md: "references" },
  ];
  pages.push({
    path: "/learn/",
    title: get("learn.title"),
    description: get("learn.subtitle"),
    crumbs: [home],
    related: [],
    jsonLd: [{ "@type": "CollectionPage", name: get("learn.title") }],
    frame: true,
  });
  for (const l of learn) {
    const title = get(`learnMenu.${l.key}`);
    const description = get(`learnMenu.${l.key}Desc`);
    pages.push({ path: `/learn/${l.slug}/`, title, description, crumbs: [home, learnRoot], related: [], jsonLd: article(title, description), markdown: l.md && `/llms/${l.md}.md`, frame: true });
  }
  pages.push({ path: "/news/", title: get("news.title"), description: get("news.lead"), crumbs: [home], related: [], jsonLd: [{ "@type": "CollectionPage", name: get("news.title") }], markdown: "/llms/news.md", frame: true });
  pages.push({ path: "/about/", title: get("about.title"), description: firstSentence(get("about.p1", { publisher: publisher.name })), crumbs: [home], related: [], jsonLd: [{ "@type": "AboutPage", name: get("about.title") }], markdown: "/llms/about.md", frame: true });
  pages.push({ path: "/privacy/", title: get("privacy.title"), description: get("privacy.lead"), crumbs: [home], related: [], jsonLd: article(get("privacy.title"), get("privacy.lead")), markdown: "/llms/privacy.md", frame: true });
  pages.push({ path: "/algorithms/", title: get("registry.title"), description: get("registry.description"), crumbs: [home, learnRoot], related: [], jsonLd: article(get("registry.title"), get("registry.description")), frame: true });
  pages.push({ path: "/contact/", title: get("contact.title"), description: get("contact.lead", { publisher: publisher.name }), crumbs: [home], related: [], jsonLd: [{ "@type": "ContactPage", name: get("contact.title") }], frame: false });
  pages.push({ path: "/updates/", title: get("updates.title"), description: get("updates.lead"), crumbs: [home], related: [], jsonLd: [], frame: false });
  pages.push({ path: "/install/", title: get("install.title"), description: firstSentence(get("install.lead")), crumbs: [home], related: [], jsonLd: [], frame: false });

  // ---- Fix guides: overview and one page per stack ----
  const latestCheck = GUIDES.map((g) => g.checked).sort().at(-1)!;
  pages.push({
    path: "/fix/",
    title: get("fixPage.title"),
    description: get("fixPage.lead"),
    crumbs: [home, learnRoot],
    related: [findingsRoot, { name: get("faqPage.title"), path: "/faq/" }],
    jsonLd: [{ "@type": "CollectionPage", name: get("fixPage.title"), description: get("fixPage.lead") }],
    updated: latestCheck,
    markdown: "/llms/fix.md",
    frame: true,
  });
  for (const g of GUIDES) {
    const title = stackTitle(get, g);
    const description = get(g.protocol === "ssh" ? "static.stackLeadSsh" : "static.stackLeadTls", { name: g.name, date: fmt(g.checked) });
    const steps = [get("static.step1", { needs: g.needs }), get("static.step2"), get("static.step3")];
    pages.push({
      path: `/fix/${g.id}/`,
      title,
      description,
      crumbs: [home, fixRoot],
      related: GUIDES.filter((x) => x.group === g.group && x.id !== g.id)
        .slice(0, 4)
        .map((x) => ({ name: stackTitle(get, x), path: `/fix/${x.id}/` })),
      jsonLd: [{ "@type": "HowTo", name: title, description, step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })), tool: g.name }],
      updated: g.checked,
      frame: true,
    });
  }

  // ---- Findings ----
  pages.push({
    path: "/findings/",
    title: get("static.findings"),
    description: get("static.findingsLead"),
    crumbs: [home, fixRoot],
    related: [],
    jsonLd: [{ "@type": "CollectionPage", name: get("static.findings") }],
    frame: true,
  });
  for (const id of FINDING_IDS) {
    const title = `${findingTitle(id)} (${id})`;
    pages.push({
      path: `/findings/${id}/`,
      title,
      description: firstSentence(get(`finding.${id}.body`)),
      crumbs: [home, fixRoot, findingsRoot],
      related: TERMS.filter((t) => t.related.includes(`finding:${id}`)).map((t) => relatedRef(t.id)),
      jsonLd: article(title, get(`finding.${id}.body`), { identifier: id }),
      frame: true,
    });
  }

  // ---- Glossary ----
  const prefix = locale === "en" ? "" : `/${locale}`;
  const termSet = { "@type": "DefinedTermSet", "@id": `${base}${prefix}/glossary/#set`, name: get("glossary.title") };
  pages.push({
    path: "/glossary/",
    title: get("glossary.title"),
    description: get("glossary.lead"),
    crumbs: [home, learnRoot],
    related: [],
    jsonLd: [{ ...termSet, hasDefinedTerm: TERMS.map((t) => ({ "@type": "DefinedTerm", name: get(`glossary.${t.id}.term`), description: get(`glossary.${t.id}.def`), url: `${base}${prefix}/glossary/${t.id}/` })) }],
    frame: true,
  });
  for (const t of TERMS) {
    const term = get(`glossary.${t.id}.term`);
    pages.push({
      path: `/glossary/${t.id}/`,
      title: term,
      description: get(`glossary.${t.id}.def`),
      crumbs: [home, learnRoot, glossaryRoot],
      related: t.related.map(relatedRef),
      jsonLd: [{ "@type": "DefinedTerm", name: term, description: get(`glossary.${t.id}.def`), inDefinedTermSet: termSet["@id"] }],
      frame: true,
    });
  }

  // ---- FAQ ----
  pages.push({
    path: "/faq/",
    title: get("faqPage.title"),
    description: get("faqPage.lead"),
    crumbs: [home, learnRoot],
    related: [fixRoot, glossaryRoot, { name: get("learnMenu.ai"), path: "/learn/ai/" }],
    jsonLd: [{ "@type": "FAQPage", mainEntity: FAQ_IDS.map((q) => ({ "@type": "Question", name: get(`faq.${q}.q`), acceptedAnswer: { "@type": "Answer", text: get(`faq.${q}.a`) } })) }],
    frame: true,
  });

  // ---- Monthly PQC index (only when there is data) ----
  const months = INDEX_MONTHS;
  if (months.length) {
    const latest = months.at(-1)!;
    const indexRoot: Crumb = { name: get("index.navLabel"), path: "/index/" };
    const monthPage = (m: (typeof months)[number], isLatest: boolean): PageMeta => {
      const title = `${get("index.title")} · ${monthLabel(m.month, locale)}`;
      const others = months.filter((x) => x !== m).slice(-3).reverse();
      return {
        path: isLatest ? "/index/" : `/index/${m.month}/`,
        title,
        description: indexHeadline(get, m, locale),
        crumbs: isLatest ? [home] : [home, indexRoot],
        related: [...others.map((x) => ({ name: `${get("index.title")} · ${monthLabel(x.month, locale)}`, path: `/index/${x.month}/` })), fixRoot],
        jsonLd: [
          {
            "@type": "Dataset",
            name: title,
            description: get("index.datasetDescription"),
            temporalCoverage: m.month,
            license: LICENSE,
            isBasedOn: `${TRANCO}list/${m.tranco.id}`,
            creator: { "@id": `${base}/#org` },
            variableMeasured: ["Post-quantum key exchange (X25519MLKEM768) negotiated with a browser-like client", "TLS 1.2 accepted", "P-256 certificate authority in the chain", "Certificate key types"],
            distribution: [
              { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${base}/index/data/${m.month}.json` },
              { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${base}/index/data/${m.month}.csv` },
            ],
          },
        ],
        updated: m.generated,
        markdown: "/llms/pqc-index.md",
        frame: true,
      };
    };
    pages.push(monthPage(latest, true), ...months.map((m) => monthPage(m, false)));
  }
  return pages;
}

/** The page for a route path ("/fix/nginx" or "/fix/nginx/"), if it is a public page. */
export function findPage(pages: PageMeta[], path: string): PageMeta | undefined {
  const p = path === "/" ? "/" : path.replace(/\/?$/, "/");
  return pages.find((x) => x.path === p);
}
