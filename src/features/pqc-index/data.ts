// Monthly PQC index data (data/index/YYYY-MM.json, written by scripts/index/run.mjs and reviewed in a pull
// request). Bundled with the website: each month holds the totals and the top 100 sites only.
import { daysToCutoff, type IndexMonth } from "../../../scripts/index/aggregate.mjs";

export type { IndexMonth, SiteRecord } from "../../../scripts/index/aggregate.mjs";
export { daysToCutoff };

// Website only: the private app has no index pages, so its bundle does not carry the data.
const files: Record<string, IndexMonth> = __TARGET__ === "site" ? import.meta.glob<IndexMonth>("../../../data/index/*.json", { eager: true, import: "default" }) : {};

/** Months, oldest first. */
export const INDEX_MONTHS: IndexMonth[] = Object.values(files)
  .filter((m) => m && typeof m.month === "string")
  .sort((a, b) => a.month.localeCompare(b.month));

export const TRANCO = "https://tranco-list.eu/";
export const CUTOFF_SOURCE = "https://blog.google/security/keeping-https-connections-safe-in-chrome/";
export const LICENSE = "https://creativecommons.org/licenses/by/4.0/";

export const monthLabel = (month: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"));

export const share = (n: number, of: number) => (of ? (n / of) * 100 : 0);

export function formatPct(n: number, of: number, locale: string, digits = 1): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(share(n, of))}%`;
}

type Get = (key: string, vars?: Record<string, string | number>) => string;

/** The quotable lead sentence: share of sites where a browser gets post-quantum key exchange. */
export function indexHeadline(get: Get, m: IndexMonth, locale: string): string {
  const s = m.summary;
  return get("index.headline", { month: monthLabel(m.month, locale), pct: formatPct(s.browserPq, s.reachable, locale, 0).replace("%", ""), reachable: String(s.reachable) });
}

export function p256Headline(get: Get, m: IndexMonth, locale: string): string {
  const s = m.summary;
  const n = s.p256.caCertain + s.p256.caLikely;
  return get("index.headlineP256", { n: String(n), pct: formatPct(n, s.reachable, locale, 0).replace("%", ""), days: String(Math.abs(daysToCutoff(m.generated))) });
}
