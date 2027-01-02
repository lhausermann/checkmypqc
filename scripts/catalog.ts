// Builds /mcp/catalog.json for the check server's MCP endpoint (server/src/mcp.rs) from the same
// sources the website uses: English locale strings, findings, fix guides and references. The server
// loads it at startup, so the MCP answers and the website can never disagree.
import { FINDING_IDS, FINDINGS, SHARED_SOURCES, TIMELINE_PATH } from "../src/features/fix/findings";
import { GUIDES } from "../src/features/fix/guides";
import { REFERENCES } from "../src/features/content/references";

type Dict = { [key: string]: Dict | string };

export interface CatalogInput {
  en: Dict;
  site: { name: string; url: string; siteUrl: string; sourceUrl: string };
  version: string;
}

const VERDICTS = ["pqc_used", "pqc_supported", "classical", "experimental", "unknown"] as const;

export function buildCatalog({ en, site, version }: CatalogInput) {
  const base = site.siteUrl.replace(/\/$/, "");
  const get = (key: string): string => {
    let cur: Dict | string | undefined = en;
    for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
    if (typeof cur !== "string") throw new Error(`catalog: missing string "${key}"`);
    return cur.replaceAll("{publisher}", site.name).replace(/^\{target\}/, "The service").replaceAll("{target}", "the service");
  };
  const reasons = en.reason as Dict;
  return {
    version,
    site: {
      name: "checkmypqc.com",
      url: base,
      publisher: site.name,
      publisherUrl: site.url,
      source: site.sourceUrl,
      fixGuides: `${base}/fix/`,
      timeline: `${base}${TIMELINE_PATH}/`,
      updates: `${base}/updates/`,
      advisory: `${base}/contact/`,
      privacy: `${base}/privacy/`,
    },
    verdicts: Object.fromEntries(
      VERDICTS.map((v) => [v, { label: get(`verdict.${v}.label`), title: get(`verdict.${v}.title`), next: get(`verdict.${v}.next`) }]),
    ),
    reasons: Object.fromEntries(Object.keys(reasons).filter((k) => typeof reasons[k] === "string").map((k) => [k, get(`reason.${k}`)])),
    modes: {
      transition: { title: get("fix.mode.transition"), text: get("fixPage.transition") },
      require: { title: get("fix.mode.require"), text: get("fixPage.require"), warning: { tls: get("fix.requireWarning.tls"), ssh: get("fix.requireWarning.ssh") } },
    },
    findings: FINDING_IDS.map((id) => {
      const f = FINDINGS[id];
      return {
        id,
        protocol: f.protocol,
        severity: f.severity,
        fix: f.fix,
        title: get(`finding.${id}.title`),
        body: get(`finding.${id}.body`),
        ...(f.source ? { source: f.source, sourceLabel: get(`finding.${id}.source`) } : {}),
        ...(f.also ? { also: f.also.map((k) => ({ url: SHARED_SOURCES[k], label: get(`findingSource.${k}`) })) } : {}),
      };
    }),
    guides: GUIDES.map((g) => {
      const step = (mode: "transition" | "require") => {
        const s = g[mode];
        if (!s) return null;
        return { ...(s.file ? { file: s.file } : {}), ...(s.code ? { code: s.code } : {}), ...(s.note ? { note: get(`guide.${g.id}.${mode}`) } : {}) };
      };
      return { id: g.id, name: g.name, group: g.group, protocol: g.protocol, needs: g.needs, source: g.source, checked: g.checked, transition: step("transition"), require: step("require") };
    }),
    references: REFERENCES.map((r) => ({ ...r, description: get(`refs.${r.id}`) })),
  };
}

export type Catalog = ReturnType<typeof buildCatalog>;
