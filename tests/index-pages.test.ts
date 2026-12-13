import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publisher } from "@publisher";
import { buildMonth, type SiteRecord } from "../scripts/index/aggregate.mjs";
import type { Registry } from "../scripts/llms";
import { buildStaticPages, LOCALES } from "../scripts/static-pages";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const dicts = Object.fromEntries(LOCALES.map((l) => [l, read(`../src/i18n/locales/${l}.json`)]));
const rec = (o: Partial<SiteRecord>): SiteRecord => ({ rank: 1, domain: "x.test", verdict: "pqc_used", reason: "pq_exchange_completed", browser: "X25519MLKEM768", tls12: true, findings: [], leaf: "RSA 2048", cas: ["RSA 2048"], ...o });
const records: SiteRecord[] = [
  rec({ rank: 1, domain: "a.test", findings: ["CMP-TLS-CERT-CA-P256", "CMP-TLS-CERT-LEAF-P256"], leaf: "ECDSA P-256", cas: ["ECDSA P-256", "ECDSA P-384"] }),
  rec({ rank: 2, domain: "b.test" }),
  rec({ rank: 3, domain: "c.test", verdict: "classical", reason: "classical_only", browser: null, tls12: false }),
  rec({ rank: 4, domain: "d.test", verdict: "unknown", reason: "dns", browser: null, tls12: null, leaf: null, cas: [] }),
];
const month = (m: string, generated: string) =>
  buildMonth({ month: m, generated, engine: "0.5.0", registry: "2", tranco: { id: "ABCDE", date: generated, top: 4, excluded: 0 }, records });
const build = (index = [month("2026-12", "2026-12-13"), month("2027-01", "2027-01-01")]) =>
  buildStaticPages({ dicts: dicts as never, registry: read("../engine/registry/registry.v2.json") as Registry, site: publisher, version: "0.0.0-test", today: "2027-01-02", analytics: publisher.analytics, index });
const byPath = (files: ReturnType<typeof build>) => new Map(files.map((f) => [f.path, f.content]));

describe("PQC index pages", () => {
  it("builds nothing without data, so the site builds before the first month exists", () => {
    const files = byPath(build([]));
    expect([...files.keys()].some((p) => p.startsWith("index/") || p.endsWith("/index/index.html"))).toBe(false);
    expect(files.has("llms/pqc-index.md")).toBe(false);
  });

  it("builds the latest page, one page per month and the data files, in every language", () => {
    const files = byPath(build());
    for (const l of LOCALES) {
      const prefix = l === "en" ? "" : `${l}/`;
      expect(files.has(`${prefix}index/index.html`), l).toBe(true);
      expect(files.has(`${prefix}index/2026-12/index.html`), l).toBe(true);
      expect(files.has(`${prefix}index/2027-01/index.html`), l).toBe(true);
    }
    for (const p of ["index/data/2026-12.json", "index/data/2027-01.csv", "index/data/latest.json", "llms/pqc-index.md"]) expect(files.has(p), p).toBe(true);
  });

  it("states the headline from the counts, with no placeholders left, and counts days after the scan", () => {
    const html = byPath(build()).get("index/index.html")!;
    // 2 of the 3 reachable sites get post-quantum from a browser (66.7% -> 67%); 1 P-256 CA; 2027-01-01 -> 73 days
    expect(html).toContain("67% of the 3 top sites that answered");
    expect(html).toContain("1 of them (33%)");
    expect(html).toContain("73 days after this scan");
    const visible = html.replace(/<script.*?<\/script>|<style.*?<\/style>/gs, "");
    expect(visible).not.toMatch(/\{[a-z]+\}/);
  });

  it("marks the page up as a Dataset with downloads and keeps third-party data to the published top", () => {
    const html = byPath(build()).get("index/index.html")!;
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]);
    const ds = ld["@graph"].find((x: { "@type": string }) => x["@type"] === "Dataset");
    expect(ds.license).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(ds.distribution).toHaveLength(2);
    expect(html).toContain("a.test");
  });

  it("lists the index in the sitemap and the navigation", () => {
    const files = byPath(build());
    expect(files.get("sitemap.xml")).toContain("https://checkmypqc.com/index/2026-12/");
    expect(files.get("fr/index/index.html")).toContain('href="/fr/index/"');
  });

  it("publishes only the top sites in the committed data", () => {
    const m = buildMonth({ month: "2026-12", generated: "2026-12-13", engine: "0.5.0", registry: "2", tranco: { id: "X", date: "2026-12-13", top: 4, excluded: 0 }, records, publishTop: 2 });
    const files = byPath(build([m]));
    expect(files.get("index/data/2026-12.csv")!.trim().split("\n")).toHaveLength(3);
    expect(files.get("index/index.html")).not.toContain("c.test");
  });
});
