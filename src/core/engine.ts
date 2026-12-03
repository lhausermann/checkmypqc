// Loads the Rust/WASM engine built by `make engine` (wasm-pack, target "web").
// `@engine` resolves to src/engine-pkg when it exists, otherwise to a stub that reports unavailability.
import type { Classification } from "./types";

export interface WasmTlsProbe {
  clientHello(): Uint8Array;
  feed(data: Uint8Array): string;
  eof(): string;
  free(): void;
}
export interface WasmSshProbe {
  clientHello(): Uint8Array;
  feed(data: Uint8Array): string;
  eof(): string;
  free(): void;
}
export interface Engine {
  version: string;
  tlsProbePlan(): string[];
  classify(observationJson: string): Classification;
  newTlsProbe(host: string, group: string): WasmTlsProbe;
  newSshProbe(): WasmSshProbe;
}

let enginePromise: Promise<Engine | null> | null = null;

export function loadEngine(): Promise<Engine | null> {
  enginePromise ??= (async () => {
    try {
      const mod = await import("@engine");
      if (!mod.available) return null;
      await mod.default();
      return {
        version: mod.engineVersion(),
        tlsProbePlan: () => mod.tlsProbePlan(),
        classify: (json: string) => JSON.parse(mod.classify(json)) as Classification,
        newTlsProbe: (host: string, group: string) => new mod.TlsProbe(host, group),
        newSshProbe: () => new mod.SshProbe(),
      };
    } catch (e) {
      console.warn("PQC engine unavailable", e);
      return null;
    }
  })();
  return enginePromise;
}
