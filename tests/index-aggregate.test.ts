import { describe, expect, it } from "vitest";
import { buildMonth, compact, daysToCutoff, summarise, type SiteRecord } from "../scripts/index/aggregate.mjs";

const chain = (...keys: string[]) => keys.map((key) => ({ key, signature: "x", pq: false }));
const probeOut = (c: Record<string, unknown>, modern: unknown[] = []) => ({
  engine: "0.5.0",
  classification: { reason: "pq_exchange_completed", pq_algorithms: [], findings: [], ...c },
  probes: [{ group: "X25519MLKEM768", certificate_chain: chain("RSA 2048") }, { group: "modern", certificate_chain: modern }],
});

describe("monthly index: one site", () => {
  it("keeps what the index needs and reads the browser's chain", () => {
    const r = compact(
      probeOut(
        { verdict: "pqc_used", browser_group: "X25519MLKEM768", tls12_accepted: true, cnsa2_accepted: true, findings: [{ id: "CMP-TLS-CERT-CA-P256", severity: "high" }] },
        chain("ECDSA P-256", "ECDSA P-256", "ECDSA P-384"),
      ),
      7,
      "example.com",
    );
    expect(r).toEqual({
      rank: 7,
      domain: "example.com",
      verdict: "pqc_used",
      reason: "pq_exchange_completed",
      browser: "X25519MLKEM768",
      tls12: true,
      findings: ["CMP-TLS-CERT-CA-P256"],
      leaf: "ECDSA P-256",
      cas: ["ECDSA P-256", "ECDSA P-384"],
      cnsa2: true,
    });
  });

  it("falls back to any probe's chain, and marks a failed probe as unknown, not classical", () => {
    expect(compact(probeOut({ verdict: "classical" }, []), 1, "a.test").leaf).toBe("RSA 2048");
    const failed = compact(null, 2, "b.test");
    expect(failed.verdict).toBe("unknown");
    expect(failed.reason).toBe("probe_failed");
  });
});

describe("monthly index: summary", () => {
  const rec = (o: Partial<SiteRecord>): SiteRecord => ({ rank: 1, domain: "x.test", verdict: "classical", reason: "classical_only", browser: null, tls12: null, findings: [], leaf: null, cas: [], ...o });
  const records = [
    rec({ rank: 1, verdict: "pqc_used", browser: "X25519MLKEM768", tls12: true, findings: ["CMP-TLS-CERT-CA-P256", "CMP-TLS-CERT-LEAF-P256"], leaf: "ECDSA P-256", cas: ["ECDSA P-256", "ECDSA P-256", "ECDSA P-384"] }),
    rec({ rank: 2, verdict: "pqc_used", reason: "browser_refused", browser: null, tls12: false }),
    rec({ rank: 3, verdict: "pqc_supported", reason: "pq_not_preferred", browser: "x25519", tls12: true }),
    rec({ rank: 4, verdict: "classical", tls12: true, findings: ["CMP-TLS-CERT-CA-P256-LIKELY"] }),
    rec({ rank: 5, verdict: "unknown", reason: "refused" }),
    rec({ rank: 6, verdict: "unknown", reason: "dns" }),
  ];
  const s = summarise(records);

  it("counts reachable sites only in the verdict shares, and unreachable ones apart", () => {
    expect(s.scanned).toBe(6);
    expect(s.reachable).toBe(4);
    expect(s.unreachable).toEqual({ total: 2, byReason: { refused: 1, dns: 1 } });
    expect(s.verdicts).toEqual({ pqc_used: 2, pqc_supported: 1, classical: 1, experimental: 0 });
  });

  it("counts a browser as getting post-quantum only when its group is an ML-KEM hybrid", () => {
    expect(s.browserPq).toBe(1);
    expect(s.browserGroups).toEqual({ X25519MLKEM768: 1 });
  });

  it("counts TLS 1.2 only where it was tested, P-256 findings, and CA key types once per site", () => {
    expect(s.tls12).toEqual({ accepted: 3, tested: 4 });
    expect(s.p256).toEqual({ caCertain: 1, caLikely: 1, leaf: 1 });
    expect(s.caKeys).toEqual({ "ECDSA P-256": 1, "ECDSA P-384": 1 });
    expect(s.leafKeys).toEqual({ "ECDSA P-256": 1 });
  });

  it("publishes the top sites only, and keeps summary counts over all of them", () => {
    const m = buildMonth({ month: "2026-12", generated: "2026-12-13", engine: "0.5.0", registry: "2", tranco: { id: "XNGVN", date: "2026-12-12", top: 6, excluded: 0 }, records, publishTop: 3 });
    expect(m.sites.map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(m.scanned).toBe(6);
    expect(m.summary.reachable).toBe(4);
  });

  it("counts days to Chrome's cutoff", () => {
    expect(daysToCutoff("2027-03-14")).toBe(1);
    expect(daysToCutoff("2027-03-15")).toBe(0);
    expect(daysToCutoff("2027-03-16")).toBe(-1);
  });
});
