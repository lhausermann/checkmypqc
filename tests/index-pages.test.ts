// The PQC index's downloads and markdown summary (scripts/index-pages.ts). The pages themselves are React
// pages, covered by tests/prerender.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildMonth, type SiteRecord } from "../scripts/index/aggregate.mjs";
import { indexFiles, indexMarkdown } from "../scripts/index-pages";

const en = JSON.parse(readFileSync(new URL("../src/i18n/locales/en.json", import.meta.url), "utf8"));
const get = (key: string, vars: Record<string, string> = {}) => {
  let s = String(key.split(".").reduce((o: Record<string, unknown> | undefined, k) => (o?.[k] as Record<string, unknown> | undefined), en) ?? key);
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
};
const rec = (o: Partial<SiteRecord>): SiteRecord => ({ rank: 1, domain: "x.test", verdict: "pqc_used", reason: "pq_exchange_completed", browser: "X25519MLKEM768", tls12: true, findings: [], leaf: "RSA 2048", cas: ["RSA 2048"], ...o });
const records: SiteRecord[] = [
  rec({ rank: 1, domain: "a.test", findings: ["CMP-TLS-CERT-CA-P256", "CMP-TLS-CERT-LEAF-P256"], leaf: "ECDSA P-256", cas: ["ECDSA P-256", "ECDSA P-384"] }),
  rec({ rank: 2, domain: "b.test" }),
  rec({ rank: 3, domain: "c.test", verdict: "classical", reason: "classical_only", browser: null, tls12: false }),
  rec({ rank: 4, domain: "d.test", verdict: "unknown", reason: "dns", browser: null, tls12: null, leaf: null, cas: [] }),
];
const month = (m: string, generated: string, publishTop?: number) =>
  buildMonth({ month: m, generated, engine: "0.5.0", registry: "2", tranco: { id: "ABCDE", date: generated, top: 4, excluded: 0 }, records, publishTop });

describe("PQC index files", () => {
  it("writes nothing without data, so the site builds before the first month exists", () => {
    expect(indexFiles([])).toEqual([]);
    expect(indexMarkdown({ en: get, months: [], base: "https://checkmypqc.com" })).toBe("");
  });

  it("writes JSON and CSV per month, and the latest month", () => {
    const files = new Map(indexFiles([month("2027-01", "2027-01-01"), month("2026-12", "2026-12-13")]).map((f) => [f.path, f.content]));
    for (const p of ["index/data/2026-12.json", "index/data/2026-12.csv", "index/data/2027-01.json", "index/data/latest.json"]) expect(files.has(p), p).toBe(true);
    expect(JSON.parse(files.get("index/data/latest.json")!).month).toBe("2027-01");
  });

  it("publishes only the top sites in the downloads", () => {
    const files = new Map(indexFiles([month("2026-12", "2026-12-13", 2)]).map((f) => [f.path, f.content]));
    const csv = files.get("index/data/2026-12.csv")!;
    expect(csv.trim().split("\n")).toHaveLength(3);
    expect(csv).not.toContain("c.test");
  });

  it("states the headline from the counts in the markdown for language models", () => {
    const md = indexMarkdown({ en: get, months: [month("2026-12", "2026-12-13"), month("2027-01", "2027-01-01")], base: "https://checkmypqc.com" });
    // 2 of the 3 reachable sites get post-quantum from a browser (67%); 1 P-256 CA; 2027-01-01 -> 73 days
    expect(md).toContain("67% of the 3 top sites that answered");
    expect(md).toContain("1 of them (33%)");
    expect(md).toContain("73 days after this scan");
    expect(md).toContain("https://checkmypqc.com/index/2027-01/");
    // Empty rows are left out; classical is explained.
    expect(md).not.toContain(get("verdict.experimental.label"));
    expect(md).not.toContain(get("finding.CMP-TLS-CERT-CA-P256-LIKELY.title"));
    expect(md).toContain(get("index.hintClassical"));
    expect(md).not.toMatch(/\{[a-z]+\}/);
  });
});
