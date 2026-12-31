export const P256_CUTOFF: string;
export interface SiteRecord {
  rank: number;
  domain: string;
  verdict: string;
  reason: string;
  browser: string | null;
  tls12: boolean | null;
  findings: string[];
  leaf: string | null;
  cas: string[];
  /** CNSA 2.0 key exchange accepted; absent in months scanned before engine 0.6. */
  cnsa2?: boolean | null;
}
export interface IndexSummary {
  scanned: number;
  reachable: number;
  unreachable: { total: number; byReason: Record<string, number> };
  verdicts: Record<string, number>;
  browserPq: number;
  browserGroups: Record<string, number>;
  tls12: { accepted: number; tested: number };
  /** Absent in months scanned before engine 0.6. */
  cnsa2?: { accepted: number; tested: number };
  findings: Record<string, number>;
  p256: { caCertain: number; caLikely: number; leaf: number };
  leafKeys: Record<string, number>;
  caKeys: Record<string, number>;
}
export interface IndexMonth {
  schema: number;
  month: string;
  generated: string;
  engine: string;
  registry: string;
  tranco: { id: string; date: string; top: number; excluded: number };
  scanned: number;
  summary: IndexSummary;
  sites: SiteRecord[];
  publishedTop: number;
}
export function compact(out: unknown, rank: number, domain: string): SiteRecord;
export function summarise(records: SiteRecord[]): IndexSummary;
export function daysToCutoff(from: string): number;
export function buildMonth(input: {
  month: string;
  generated: string;
  engine: string;
  registry: string;
  tranco: IndexMonth["tranco"];
  records: SiteRecord[];
  publishTop?: number;
}): IndexMonth;
