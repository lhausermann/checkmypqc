// The monthly PQC index as crawlable pages: /index/ (latest month, history) and /index/YYYY-MM/, plus the
// data files (JSON, CSV) and a markdown summary for language models. Built from data/index/YYYY-MM.json
// (scripts/index/run.mjs). With no data files there are no index pages: the site builds as before.
import { daysToCutoff, type IndexMonth, type SiteRecord } from "./index/aggregate.mjs";
import type { Crumb, Page, StaticFile } from "./static-pages";

type Get = (key: string, vars?: Record<string, string>) => string;

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const TRANCO = "https://tranco-list.eu/";
const CUTOFF_SOURCE = "https://blog.google/security/keeping-https-connections-safe-in-chrome/";
const LICENSE = "https://creativecommons.org/licenses/by/4.0/";

export const INDEX_CSS = `.bars{display:grid;gap:.55rem;margin:.75rem 0 1.25rem}.bar{display:grid;grid-template-columns:minmax(0,1fr) 5.5rem;gap:.15rem .75rem;align-items:center}
.bar .lbl{grid-column:1/-1;font-size:.92rem}.bar .track{height:.7rem;background:var(--soft);border-radius:999px;overflow:hidden;border:1px solid var(--border)}
.bar .fill{display:block;height:100%;background:var(--primary)}.bar .fill.warn{background:var(--high)}.bar .fill.mid{background:var(--medium)}.bar .fill.mute{background:var(--low)}
.bar .val{text-align:right;font-variant-numeric:tabular-nums;font-size:.9rem}
.tbl{overflow-x:auto;margin:.5rem 0 1.25rem}.tbl table{border-collapse:collapse;width:100%;font-size:.88rem}.tbl th,.tbl td{border-bottom:1px solid var(--border);padding:.35rem .5rem;text-align:left;vertical-align:top}.tbl th{font-weight:600;white-space:nowrap}.tbl td.num{text-align:right;font-variant-numeric:tabular-nums}`;

/** Months, oldest first. */
function sortMonths(months: IndexMonth[]): IndexMonth[] {
  return [...months].sort((a, b) => a.month.localeCompare(b.month));
}

function csv(m: IndexMonth): string {
  const q = (v: string | number | boolean | null) => (v === null ? "" : /[",\n;]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  const head = "rank,domain,verdict,reason,browser_group,tls12_accepted,leaf_key,ca_keys,findings";
  const rows = m.sites.map((s: SiteRecord) => [s.rank, s.domain, s.verdict, s.reason, s.browser, s.tls12, s.leaf, s.cas.join(";"), s.findings.join(";")].map(q).join(","));
  return [head, ...rows].join("\n") + "\n";
}

export function indexPages(a: { email?: string; loc: string; get: Get; months: IndexMonth[]; base: string; home: Crumb; prefix: string }): { pages: Page[]; files: StaticFile[] } {
  const { loc, get, base, home } = a;
  const months = sortMonths(a.months);
  if (!months.length) return { pages: [], files: [] };
  const latest = months.at(-1)!;
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(loc, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  const monthName = (m: string) => new Intl.DateTimeFormat(loc, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(m + "-01T00:00:00Z"));
  const num = (n: number, d = 1) => new Intl.NumberFormat(loc, { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
  const share = (n: number, of: number) => (of ? (n / of) * 100 : 0);
  const pct = (n: number, of: number, d = 1) => `${num(share(n, of), d)}%`;
  const bar = (label: string, n: number, of: number, cls = "") =>
    `<div class="bar"><span class="lbl">${esc(label)}</span><span class="track" role="img" aria-label="${esc(label)}: ${pct(n, of)}"><span class="fill ${cls}" style="width:${share(n, of).toFixed(1)}%"></span></span><span class="val">${pct(n, of)} <span class="meta">(${n})</span></span></div>`;
  const path = (m: IndexMonth) => `/index/${m.month}/`;
  const dataPath = (m: IndexMonth, ext: string) => `/index/data/${m.month}.${ext}`;

  const render = (m: IndexMonth, isLatest: boolean): Page => {
    const s = m.summary;
    const days = daysToCutoff(m.generated);
    const p256 = s.p256.caCertain + s.p256.caLikely;
    const pqOther = Math.max(0, s.verdicts.pqc_used + s.verdicts.pqc_supported - s.browserPq);
    const title = `${get("index.title")} · ${monthName(m.month)}`;
    const headline = get("index.headline", { month: monthName(m.month), pct: num(share(s.browserPq, s.reachable), 0), reachable: String(s.reachable) });
    const headlineP256 = get("index.headlineP256", { n: String(p256), pct: num(share(p256, s.reachable), 0), days: String(Math.abs(days)) });

    const keyExchange = [
      bar(get("index.rowBrowserPq"), s.browserPq, s.reachable),
      bar(get("index.rowPqOther"), pqOther, s.reachable, "mute"),
      bar(get("verdict.experimental.label"), s.verdicts.experimental, s.reachable, "mid"),
      bar(get("verdict.classical.label"), s.verdicts.classical, s.reachable, "warn"),
    ].join("");
    const find = (id: string) => get(`finding.${id}.title`);
    const chain = [
      bar(find("CMP-TLS-CERT-CA-P256"), s.p256.caCertain, s.reachable, "warn"),
      bar(find("CMP-TLS-CERT-CA-P256-LIKELY"), s.p256.caLikely, s.reachable, "mid"),
      bar(find("CMP-TLS-CERT-LEAF-P256"), s.p256.leaf, s.reachable, "mute"),
      bar(find("CMP-TLS-TLS12-ACCEPTED"), s.tls12.accepted, s.tls12.tested, "mute"),
    ].join("");

    const history = months
      .slice()
      .reverse()
      .map((x) => {
        const y = x.summary;
        const cell = (n: number, of: number) => `<td class="num">${pct(n, of)}</td>`;
        return `<tr><td><a href="${a.prefix}${path(x)}">${esc(monthName(x.month))}</a></td><td class="num">${y.reachable}</td>${cell(y.browserPq, y.reachable)}${cell(y.tls12.accepted, y.tls12.tested)}${cell(y.p256.caCertain + y.p256.caLikely, y.reachable)}</tr>`;
      })
      .join("");

    const top = m.sites
      .map((r) => {
        const result = get(`verdict.${r.verdict}.label`);
        const cas = r.cas.length ? [...new Set(r.cas)].join(", ") : get("index.none");
        return `<tr><td class="num">${r.rank}</td><td>${esc(r.domain)}</td><td>${esc(result)}</td><td>${esc(r.browser ?? "–")}</td><td>${esc(r.leaf ?? "–")}</td><td>${esc(cas)}</td></tr>`;
      })
      .join("");

    const methodVars = { top: String(m.tranco.top), id: m.tranco.id, date: fmtDate(m.tranco.date), workers: "8" };
    const body = [
      `<p>${esc(headlineP256)} <a href="${CUTOFF_SOURCE}">${esc(get("static.source"))}</a></p>`,
      `<p class="meta">${esc(get("index.scanned", { scanned: String(s.scanned), reachable: String(s.reachable), unreachable: String(s.unreachable.total) }))}</p>`,
      `<h2>${esc(get("index.keyExchangeTitle"))}</h2><p>${esc(get("index.keyExchangeLead"))}</p><div class="bars">${keyExchange}</div>`,
      `<h2>${esc(get("index.chainTitle"))}</h2><p>${esc(get("index.chainLead"))}</p><div class="bars">${chain}</div>`,
      `<h2>${esc(get("index.trendTitle"))}</h2><div class="tbl"><table><thead><tr><th>${esc(get("index.colMonth"))}</th><th>${esc(get("index.colReachable"))}</th><th>${esc(get("index.colBrowserPq"))}</th><th>${esc(get("index.colTls12"))}</th><th>${esc(get("index.colP256Ca"))}</th></tr></thead><tbody>${history}</tbody></table></div>`,
      `<h2>${esc(get("index.topTitle"))}</h2><p>${esc(get("index.topLead"))}</p><div class="tbl"><table><thead><tr><th>${esc(get("index.colRank"))}</th><th>${esc(get("index.colSite"))}</th><th>${esc(get("index.colResult"))}</th><th>${esc(get("index.colBrowser"))}</th><th>${esc(get("index.colLeaf"))}</th><th>${esc(get("index.colChain"))}</th></tr></thead><tbody>${top}</tbody></table></div>`,
      `<h2>${esc(get("index.methodTitle"))}</h2><ul>${[1, 2, 3, 4, 5, 6].map((n) => `<li>${esc(get(`index.m${n}`, methodVars))}</li>`).join("")}</ul><p class="meta"><a href="${TRANCO}">Tranco</a> · <a href="${CUTOFF_SOURCE}">${esc(get("static.source"))}: Chrome</a> · <a href="${base}/#/learn/how-it-works">${esc(get("learnMenu.howItWorks"))}</a></p>`,
      `<h2>${esc(get("index.downloadTitle"))}</h2><p>${esc(get("index.downloadLead"))}</p><ul><li><a href="${dataPath(m, "json")}">${esc(get("index.downloadJson"))}</a></li><li><a href="${dataPath(m, "csv")}">${esc(get("index.downloadCsv"))}</a></li></ul>`,
      `<h2>${esc(get("index.correctionsTitle"))}</h2><p>${esc(get("index.corrections"))} <a href="/#/contact">${esc(get("footer.contact"))}</a>${a.email ? ` · <a href="mailto:${esc(a.email)}">${esc(a.email)}</a>` : ""}</p>`,
      `<h2>${esc(get("index.notWebsitesTitle"))}</h2><p>${esc(get("index.notWebsites", { scanned: String(s.scanned), reachable: String(s.reachable), dns: String(s.unreachable.byReason.dns ?? 0), other: String(s.unreachable.total - (s.unreachable.byReason.dns ?? 0)) }))}</p>`,
    ].join("\n");

    const dataset = {
      "@type": "Dataset",
      name: title,
      description: get("index.datasetDescription"),
      temporalCoverage: m.month,
      license: LICENSE,
      isBasedOn: `${TRANCO}list/${m.tranco.id}`,
      creator: { "@id": `${base}/#org` },
      variableMeasured: ["Post-quantum key exchange (X25519MLKEM768) negotiated with a browser-like client", "TLS 1.2 accepted", "P-256 certificate authority in the chain", "Certificate key types"],
      distribution: [
        { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${base}${dataPath(m, "json")}` },
        { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${base}${dataPath(m, "csv")}` },
      ],
    };
    const others = months.filter((x) => x !== m).slice(-3).reverse();
    return {
      key: isLatest ? "index:latest" : `index:${m.month}`,
      path: isLatest ? "/index/" : path(m),
      title: isLatest ? `${get("index.title")} · ${monthName(m.month)}` : title,
      description: headline,
      body,
      crumbs: [home],
      related: [...(isLatest ? [] : [{ title: get("index.title"), path: "/index/" }]), ...others.map((x) => ({ title: `${get("index.title")} · ${monthName(x.month)}`, path: path(x) })), { title: get("learnMenu.fix"), path: "/fix/" }],
      jsonLd: [dataset],
      updated: m.generated,
      markdown: "/llms/pqc-index.md",
    };
  };

  const pages = [render(latest, true), ...months.map((m) => render(m, false))];
  const files: StaticFile[] = months.flatMap((m) => [
    { path: `index/data/${m.month}.json`, content: JSON.stringify(m, null, 1) + "\n" },
    { path: `index/data/${m.month}.csv`, content: csv(m) },
  ]);
  files.push({ path: "index/data/latest.json", content: JSON.stringify(latest, null, 1) + "\n" });
  return { pages, files };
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
  return [
    `# ${g("index.title")}`,
    `> ${g("index.lead")}`,
    g("index.headline", { month, pct: ((s.browserPq / (s.reachable || 1)) * 100).toFixed(0), reachable: String(s.reachable) }),
    g("index.headlineP256", { n: String(p256), pct: ((p256 / (s.reachable || 1)) * 100).toFixed(0), days: String(Math.abs(days)) }) + ` Source: ${CUTOFF_SOURCE}`,
    g("index.scanned", { scanned: String(s.scanned), reachable: String(s.reachable), unreachable: String(s.unreachable.total) }),
    `## ${g("index.keyExchangeTitle")}`,
    [`- ${g("index.rowBrowserPq")}: ${pct(s.browserPq, s.reachable)} (${s.browserPq})`, `- ${g("verdict.classical.label")}: ${pct(s.verdicts.classical, s.reachable)} (${s.verdicts.classical})`].join("\n"),
    `## ${g("index.chainTitle")}`,
    [
      `- ${g("finding.CMP-TLS-CERT-CA-P256.title")}: ${pct(s.p256.caCertain, s.reachable)} (${s.p256.caCertain})`,
      `- ${g("finding.CMP-TLS-CERT-CA-P256-LIKELY.title")}: ${pct(s.p256.caLikely, s.reachable)} (${s.p256.caLikely})`,
      `- ${g("finding.CMP-TLS-CERT-LEAF-P256.title")}: ${pct(s.p256.leaf, s.reachable)} (${s.p256.leaf})`,
      `- ${g("finding.CMP-TLS-TLS12-ACCEPTED.title")}: ${pct(s.tls12.accepted, s.tls12.tested)} (${s.tls12.accepted})`,
    ].join("\n"),
    `## ${g("index.methodTitle")}`,
    [1, 2, 3, 4, 5, 6].map((n) => `- ${g(`index.m${n}`, { top: String(m.tranco.top), id: m.tranco.id, date: m.tranco.date, workers: "8" })}`).join("\n"),
    `Data: ${a.base}/index/data/latest.json · ${a.base}/index/${m.month}/ (${LICENSE})`,
  ].join("\n\n") + "\n";
}

