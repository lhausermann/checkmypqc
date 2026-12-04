import { describe, expect, it } from "vitest";
import { validObservationShape } from "@/core/export";

const base = {
  id: "o1",
  assetId: "a1",
  observedAt: "2026-12-04T10:00:00Z",
  classification: {
    verdict: "pqc_used",
    reason: "pq_exchange_completed",
    pq_algorithms: ["X25519MLKEM768"],
    draft_algorithms: [],
    classical_algorithms: [],
    unrecognised_algorithms: [],
    browser_group: "X25519MLKEM768",
    tls12_accepted: true,
  },
};

describe("untrusted observations (imports and share links)", () => {
  it("accepts the Phase B fields when well formed", () => {
    const tls = [{ group: "modern", result: "completed", certificate_chain: [{ key: "ECDSA P-256", signature: "ECDSA with SHA-256", pq: false }] }];
    expect(validObservationShape({ ...base, tls })).toBe(true);
    const ssh = { kex_algorithms: [], host_key_algorithms: [], client_outcomes: [{ client: "openssh_10", kex: "mlkem768x25519-sha256" }, { client: "classical_client" }] };
    expect(validObservationShape({ ...base, ssh })).toBe(true);
  });

  it("rejects malformed certificate chains and client outcomes", () => {
    expect(validObservationShape({ ...base, tls: [{ group: "modern", result: "completed", certificate_chain: [{ key: 1 }] }] })).toBe(false);
    expect(validObservationShape({ ...base, tls: [{ group: "modern", result: "completed", certificate_chain: Array(11).fill({ key: "k", signature: "s" }) }] })).toBe(false);
    expect(validObservationShape({ ...base, ssh: { kex_algorithms: [], host_key_algorithms: [], client_outcomes: [{ client: "x", kex: 5 }] } })).toBe(false);
    expect(validObservationShape({ ...base, classification: { ...base.classification, browser_group: { evil: true } } })).toBe(false);
  });

  it("accepts findings with stable ids and rejects anything else", () => {
    const withFindings = (findings: unknown) => ({ ...base, classification: { ...base.classification, findings } });
    expect(validObservationShape(withFindings([{ id: "CMP-TLS-TLS12-ACCEPTED", severity: "low" }]))).toBe(true);
    expect(validObservationShape(withFindings([]))).toBe(true);
    expect(validObservationShape(withFindings([{ id: "CMP-TLS-X", severity: "critical" }]))).toBe(false);
    expect(validObservationShape(withFindings([{ id: "<img src=x>", severity: "high" }]))).toBe(false);
    expect(validObservationShape(withFindings([{ id: "cmp-tls-kx-classical", severity: "high" }]))).toBe(false);
    expect(validObservationShape(withFindings({ id: "CMP-TLS-KX-CLASSICAL" }))).toBe(false);
    expect(validObservationShape(withFindings(Array(21).fill({ id: "CMP-TLS-KX-CLASSICAL", severity: "high" })))).toBe(false);
  });
});
