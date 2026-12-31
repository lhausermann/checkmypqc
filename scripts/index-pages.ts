// The monthly PQC index's files for download and for language models: /index/data/*.json|csv and
// /llms/pqc-index.md, built from data/index/YYYY-MM.json (scripts/index/run.mjs). The pages themselves
// are React pages (src/features/pqc-index/IndexPage.tsx), prerendered like every other page.
import { daysToCutoff, type IndexMonth, type SiteRecord } from "./index/aggregate.mjs";

export interface StaticFile {
  path: string;
  content: string;
}

type Get = (key: string, vars?: Record<string, string>) => string;
const CUTOFF_SOURCE = "https://blog.google/security/keeping-https-connections-safe-in-chrome/";
const LICENSE = "https://creativecommons.org/licenses/by/4.0/";

/** Months, oldest first. */
function sortMonths(months: IndexMonth[]): IndexMonth[] {
  return [...months].sort((a, b) => a.month.localeCompare(b.month));
}

function csv(m: IndexMonth): string {
  const q = (v: string | number | boolean | null) => (v === null ? "" : /[",\n;]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  const head = "rank,domain,verdict,reason,browser_group,tls12_accepted,leaf_key,ca_keys,findings,cnsa2_accepted";
  const rows = m.sites.map((s: SiteRecord) => [s.rank, s.domain, s.verdict, s.reason, s.browser, s.tls12, s.leaf, s.cas.join(";"), s.findings.join(";"), s.cnsa2 ?? null].map(q).join(","));
  return [head, ...rows].join("\n") + "\n";
}

/** Data downloads for every month: /index/data/YYYY-MM.json and .csv, and /index/data/latest.json. */
export function indexFiles(input: IndexMonth[]): StaticFile[] {
  const months = sortMonths(input);
  if (!months.length) return [];
  const files: StaticFile[] = months.flatMap((m) => [
    { path: `index/data/${m.month}.json`, content: JSON.stringify(m, null, 1) + "\n" },
    { path: `index/data/${m.month}.csv`, content: csv(m) },
  ]);
  files.push({ path: "index/data/latest.json", content: JSON.stringify(months.at(-1), null, 1) + "\n" });
  return files;
}

/** English markdown summary of the latest month for language models (/llms/pqc-index.md). */
export function indexMarkdown(a: { en: Get; months: IndexMonth[]; base: string }): string {
  const months = sortMonths(a.months);
  if (!months.length) return "";
  const m = months.at(-1)!;
  const s = m.summary;
  const pct = (n: number, of: number) => `${of ? ((n / of) * 100).toFixed(1) : "0.0"}%`;
  const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(m.month + "-01T00:00:00Z"));
  const days = daysToCutoff(m.generated);
  const p256 = s.p256.caCertain + s.p256.caLikely;
  const g = a.en;
  const pqOther = Math.max(0, s.verdicts.pqc_used + s.verdicts.pqc_supported - s.browserPq);
  const noTls13 = s.findings["CMP-TLS-NO-TLS13"] ?? 0;
  const classicalHint = g("index.hintClassical") + (noTls13 ? " " + g("index.hintNoTls13", { n: String(noTls13) }) : "");
  // Rows with a zero count are left out, as on the page.
  const rows = (r: [string, number, number, string?][]) =>
    r
      .filter(([, n]) => n > 0)
      .map(([label, n, of, hint]) => `- ${label}: ${pct(n, of)} (${n})${hint ? ` — ${hint}` : ""}`)
      .join("\n");
  return [
    `# ${g("index.title")}`,
    `> ${g("index.lead")}`,
    g("index.headline", { month, pct: ((s.browserPq / (s.reachable || 1)) * 100).toFixed(0), reachable: String(s.reachable) }),
    g("index.headlineP256", { n: String(p256), pct: ((p256 / (s.reachable || 1)) * 100).toFixed(0), days: String(Math.abs(days)) }) + ` Source: ${CUTOFF_SOURCE}`,
    g("index.scanned", { scanned: String(s.scanned), reachable: String(s.reachable), unreachable: String(s.unreachable.total) }),
    `## ${g("index.keyExchangeTitle")}`,
    rows([
      [g("index.rowBrowserPq"), s.browserPq, s.reachable, g("index.hintBrowserPq")],
      [g("index.rowPqOther"), pqOther, s.reachable, g("index.hintPqOther")],
      [g("verdict.experimental.label"), s.verdicts.experimental, s.reachable, g("index.hintExperimental")],
      [g("verdict.classical.label"), s.verdicts.classical, s.reachable, classicalHint],
      [g("index.rowCnsa2"), s.cnsa2?.accepted ?? 0, s.cnsa2?.tested ?? 0, g("index.hintCnsa2")],
    ]),
    `## ${g("index.chainTitle")}`,
    rows([
      [g("finding.CMP-TLS-CERT-CA-P256.title"), s.p256.caCertain, s.reachable],
      [g("finding.CMP-TLS-CERT-LEAF-P256.title"), s.p256.leaf, s.reachable],
      [g("finding.CMP-TLS-CERT-CA-P256-LIKELY.title"), s.p256.caLikely, s.reachable],
      [g("finding.CMP-TLS-TLS12-ACCEPTED.title"), s.tls12.accepted, s.tls12.tested],
    ]),
    `## ${g("index.methodTitle")}`,
    [1, 2, 3, 4, 5, 6].map((n) => `- ${g(`index.m${n}`, { top: String(m.tranco.top), id: m.tranco.id, date: m.tranco.date, workers: "8" })}`).join("\n"),
    `Data: ${a.base}/index/data/latest.json · ${a.base}/index/${m.month}/ (${LICENSE})`,
  ].join("\n\n") + "\n";
}

