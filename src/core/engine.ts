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
  /** Bytes to send after a feed (the ML-KEM exchange once the KEXINIT is read). */
  outgoing(): Uint8Array;
  /** True once the KEXINIT is read: eof() then returns a usable result. */
  hasResult(): boolean;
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
let lastError: string | null = null;

/** Why the engine failed to load, for display. Null while loading, on success, or when not built. */
export function engineLoadError(): string | null {
  return lastError;
}

export function loadEngine(): Promise<Engine | null> {
  enginePromise ??= (async () => {
    try {
      const mod = await import("@engine");
      if (!mod.available) return null;
      // Fetch the bytes and instantiate from a buffer rather than letting the wasm-bindgen glue call
      // WebAssembly.instantiateStreaming: in an Isolated Web App the streaming path can fail on
      // isolated-app:// responses, and the glue rethrows instead of falling back.
      const res = await fetch(mod.wasmUrl);
      if (!res.ok) throw new Error(`fetching the engine failed: ${res.status} ${res.statusText}`);
      await mod.default({ module_or_path: await res.arrayBuffer() });
      return {
        version: mod.engineVersion(),
        tlsProbePlan: () => mod.tlsProbePlan(),
        classify: (json: string) => JSON.parse(mod.classify(json)) as Classification,
        newTlsProbe: (host: string, group: string) => new mod.TlsProbe(host, group),
        newSshProbe: () => new mod.SshProbe(),
      };
    } catch (e) {
      console.warn("PQC engine unavailable", e);
      lastError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      return null;
    }
  })();
  return enginePromise;
}
