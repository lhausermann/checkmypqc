import { describe, expect, it } from "vitest";
import { decodeShare, encodeShare } from "../src/core/share";
import type { Observation } from "../src/core/types";

const obs: Observation = {
  id: "x",
  assetId: "y",
  observedAt: "2026-12-03T10:00:00Z",
  method: "remote",
  engineVersion: "0.1.0",
  registryVersion: "1",
  probeProfile: "tls-v1-single-group",
  tls: [{ group: "X25519MLKEM768", result: "completed", cipher_suite: "TLS_AES_128_GCM_SHA256" }],
  classification: { verdict: "pqc_used", reason: "pq_exchange_completed", evidence_level: "completed", pq_algorithms: ["X25519MLKEM768"], draft_algorithms: [], classical_algorithms: [], unrecognised_algorithms: [] },
  excerpt: "deadbeef".repeat(500),
};

describe("share links", () => {
  it("round-trips through the URL fragment without raw evidence", async () => {
    const url = await encodeShare({ protocol: "tls", host: "example.com", port: 443 }, obs);
    expect(url).toMatch(/^https:\/\/checkmypqc\.com\/#\/r\?d=[A-Za-z0-9_-]+$/);
    expect(url.length).toBeLessThan(1000);
    const d = new URL(url).hash.split("d=")[1];
    const r = await decodeShare(d);
    expect(r?.asset).toMatchObject({ protocol: "tls", host: "example.com", port: 443, sni: "example.com" });
    expect(r?.obs.classification.verdict).toBe("pqc_used");
    expect(r?.obs.excerpt).toBeUndefined();
  });

  it("rejects tampered or hostile links", async () => {
    expect(await decodeShare("not base64!")).toBeNull();
    expect(await decodeShare("AAAA")).toBeNull();
    expect(await decodeShare("")).toBeNull();
    const url = await encodeShare({ protocol: "tls", host: "example.com", port: 443 }, { ...obs, classification: { ...obs.classification, verdict: "hacked" as never } });
    expect(await decodeShare(new URL(url).hash.split("d=")[1])).toBeNull();
  });
});
