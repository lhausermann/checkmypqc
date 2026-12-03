import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { buildCsv, buildExport, parseImport } from "../src/core/export";
import { parseAssetInput } from "../src/core/asset";
import type { Observation } from "../src/core/types";
import { cleanAllBrowserData, MemoryStore, openStore, pruneList } from "../src/store/db";

const obs = (assetId: string, minutes: number, error = false): Observation => ({
  id: crypto.randomUUID(),
  assetId,
  observedAt: new Date(Date.UTC(2026, 0, 1, 0, minutes)).toISOString(),
  method: "live",
  engineVersion: "0.1.0",
  registryVersion: "1",
  probeProfile: "test",
  classification: { verdict: error ? "unknown" : "pqc_used", reason: "x", pq_algorithms: [], draft_algorithms: [], classical_algorithms: [], unrecognised_algorithms: [] },
  error: error ? { code: "timeout" } : undefined,
});

const input = (s: string) => {
  const r = parseAssetInput(s);
  if (!r.ok) throw new Error();
  return r.asset;
};

describe("store", () => {
  it("keeps at most 20 observations and never drops the latest good one", () => {
    const list = [obs("a", 0), ...Array.from({ length: 25 }, (_, i) => obs("a", i + 1, true))];
    const drop = pruneList(list);
    expect(list.length - drop.length).toBe(20);
    expect(drop).not.toContain(list[0]);
  });

  it("persists, dedupes, removes and cleans everything", async () => {
    const s = await openStore();
    expect(s.persistent).toBe(true);
    const a = await s.addAsset(input("example.com"));
    const b = await s.addAsset(input("https://EXAMPLE.com/path"));
    expect(b.id).toBe(a.id);
    await s.addObservation(obs(a.id, 1));
    await s.setSettings({ locale: "fr" });
    expect((await s.observations(a.id)).length).toBe(1);
    await s.removeAsset(a.id);
    expect(await s.allObservations()).toEqual([]);
    await s.addAsset(input("example.org"));
    await cleanAllBrowserData(s);
    const fresh = await openStore();
    expect(await fresh.listAssets()).toEqual([]);
    expect(await fresh.getSettings()).toEqual({});
  });

  it("round-trips export/import and rejects bad files", async () => {
    const m = new MemoryStore();
    const a = await m.addAsset(input("example.com"));
    await m.addObservation(obs(a.id, 1));
    const file = JSON.stringify(buildExport(await m.listAssets(), await m.allObservations()));
    const r = parseImport(file);
    expect(r.ok).toBe(true);
    expect(parseImport("nope")).toEqual({ ok: false, error: "not_json" });
    expect(parseImport(JSON.stringify({ schema: "pqc-check/export", version: 99 }))).toEqual({ ok: false, error: "unsupported_version" });
    const evil = JSON.parse(file);
    evil.assets[0].host = "<script>";
    expect(parseImport(JSON.stringify(evil))).toEqual({ ok: false, error: "invalid" });
  });

  it("escapes CSV formula injection", async () => {
    const m = new MemoryStore();
    const a = await m.addAsset(input("example.com"), "=HYPERLINK(1)");
    const csv = buildCsv([a], new Map());
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
  });
});
