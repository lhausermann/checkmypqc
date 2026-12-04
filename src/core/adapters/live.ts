// Live adapter: Direct Sockets (Isolated Web App) + the Rust/WASM engine.
// JS owns the sockets; the engine only turns bytes into bytes and observations.
import { loadEngine, type Engine } from "../engine";
import { registry } from "../registry";
import type { Asset, ErrorCode, Observation, SshOutcome, TlsOutcome } from "../types";
import type { CheckAdapter, CheckOptions } from "./types";

export const ATTEMPT_TIMEOUT_MS = 10_000;
const MAX_EXCERPT_HEX = 16 * 1024;
const PER_PROBE_EXCERPT_BYTES = 1024;

export class CheckError extends Error {
  constructor(public code: ErrorCode, message?: string) {
    super(message ?? code);
  }
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function mapSocketError(e: unknown): CheckError {
  if (e instanceof CheckError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  const m = msg.toLowerCase();
  if (m.includes("name_not_resolved") || m.includes("resolve")) return new CheckError("dns", msg);
  if (m.includes("refused")) return new CheckError("refused", msg);
  if (m.includes("timed out") || m.includes("timeout")) return new CheckError("timeout", msg);
  return new CheckError("unreachable", msg);
}

interface Conversation {
  hello: Uint8Array;
  feed(data: Uint8Array): string;
  eof(): string;
}

/** One TCP connection: send the probe's first flight, feed replies until it is done. */
async function converse(
  asset: Asset,
  probe: Conversation,
  signal: AbortSignal,
): Promise<{ outcome: unknown; endpoint: string; received: Uint8Array }> {
  if (signal.aborted) throw new CheckError("cancelled");
  const socket = new TCPSocket(asset.host, asset.port, { noDelay: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const received: Uint8Array[] = [];
  let receivedLen = 0;
  const cleanup = () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
    socket.close().catch(() => {});
  };
  let rejectRun: (e: CheckError) => void = () => {};
  let connected = false;
  const onAbort = () => rejectRun(new CheckError("cancelled"));
  signal.addEventListener("abort", onAbort);

  const run = new Promise<{ outcome: unknown; endpoint: string; received: Uint8Array }>((resolve, reject) => {
    rejectRun = reject;
    // Connected but no answer by the deadline: the server stayed silent (not the same as unreachable).
    timer = setTimeout(() => reject(new CheckError(connected ? "silent" : "timeout")), ATTEMPT_TIMEOUT_MS);
    (async () => {
      const { readable, writable, remoteAddress, remotePort } = await socket.opened;
      connected = true;
      const endpoint = `${remoteAddress.includes(":") ? `[${remoteAddress}]` : remoteAddress}:${remotePort}`;
      const writer = writable.getWriter();
      await writer.write(probe.hello);
      writer.releaseLock();
      const reader = readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done || !value) {
            resolve({ outcome: JSON.parse(probe.eof()).outcome, endpoint, received: concat(received) });
            return;
          }
          if (receivedLen < PER_PROBE_EXCERPT_BYTES) {
            received.push(value.slice(0, PER_PROBE_EXCERPT_BYTES - receivedLen));
            receivedLen += value.length;
          }
          const step = JSON.parse(probe.feed(value)) as { done: boolean; outcome?: unknown };
          if (step.done) {
            resolve({ outcome: step.outcome, endpoint, received: concat(received) });
            return;
          }
        }
      } finally {
        reader.releaseLock();
      }
    })().catch((e) => reject(mapSocketError(e)));
  });
  try {
    return await run;
  } finally {
    cleanup();
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function baseObservation(engine: Engine, asset: Asset): Omit<Observation, "classification"> {
  return {
    id: crypto.randomUUID(),
    assetId: asset.id,
    observedAt: new Date().toISOString(),
    method: "live",
    engineVersion: engine.version,
    registryVersion: registry.version,
    probeProfile: asset.protocol === "tls" ? "tls-v2-browser-and-groups" : "ssh-v1-kexinit",
  };
}

async function checkTls(engine: Engine, asset: Asset, opts: CheckOptions): Promise<Observation> {
  const probes: TlsOutcome[] = [];
  let endpoint: string | undefined;
  let excerpt = "";
  let lastError: CheckError | undefined;
  for (const group of engine.tlsProbePlan()) {
    opts.onProgress?.({ step: "probing", group });
    const p = engine.newTlsProbe(asset.sni ?? "", group);
    try {
      const r = await converse(asset, { hello: p.clientHello(), feed: (d) => p.feed(d), eof: () => p.eof() }, opts.signal);
      const outcome = r.outcome as TlsOutcome;
      probes.push(outcome);
      endpoint ??= r.endpoint;
      if (excerpt.length < MAX_EXCERPT_HEX) excerpt += `# ${group}\n${hex(r.received)}\n`;
      opts.onProgress?.({ step: "probing", group, result: outcome.result });
    } catch (e) {
      const err = mapSocketError(e);
      if (err.code === "cancelled") throw err;
      lastError = err;
      probes.push({ group, result: "error", detail: err.code });
      opts.onProgress?.({ step: "probing", group, result: "error" });
      // Unreachable on the first attempt: further attempts would only repeat the failure.
      if (probes.length === 1 && (err.code === "dns" || err.code === "refused" || err.code === "unreachable")) break;
    } finally {
      p.free();
    }
  }
  const ok = probes.filter((p) => p.result !== "error");
  const error = ok.length === 0 && lastError ? { code: lastError.code, message: lastError.message } : undefined;
  const classification = engine.classify(
    JSON.stringify({
      protocol: "tls",
      probes: ok.map(({ group, result, selected_group }) => ({ group, result, selected_group })),
      error: error?.code,
    }),
  );
  return {
    ...baseObservation(engine, asset),
    endpoint,
    tls: probes,
    classification,
    error,
    excerpt: excerpt.slice(0, MAX_EXCERPT_HEX) || undefined,
  };
}

async function checkSsh(engine: Engine, asset: Asset, opts: CheckOptions): Promise<Observation> {
  opts.onProgress?.({ step: "probing", group: "KEXINIT" });
  const p = engine.newSshProbe();
  try {
    const r = await converse(asset, { hello: p.clientHello(), feed: (d) => p.feed(d), eof: () => p.eof() }, opts.signal);
    const ssh = r.outcome as SshOutcome;
    const classification = engine.classify(JSON.stringify({ protocol: "ssh", ssh }));
    return {
      ...baseObservation(engine, asset),
      endpoint: r.endpoint,
      ssh,
      classification,
      excerpt: hex(r.received).slice(0, MAX_EXCERPT_HEX),
    };
  } catch (e) {
    const err = mapSocketError(e);
    if (err.code === "cancelled") throw err;
    return {
      ...baseObservation(engine, asset),
      classification: engine.classify(JSON.stringify({ protocol: "ssh", error: err.code })),
      error: { code: err.code, message: err.message },
    };
  } finally {
    p.free();
  }
}

export function directSocketsAvailable(): boolean {
  return typeof (globalThis as { TCPSocket?: unknown }).TCPSocket === "function";
}

export async function createLiveAdapter(): Promise<CheckAdapter | null> {
  if (!directSocketsAvailable()) return null;
  const engine = await loadEngine();
  if (!engine) return null;
  return {
    kind: "live",
    evidenceLevels: ["completed", "capability", "advertised"],
    check: (asset, opts) => (asset.protocol === "tls" ? checkTls(engine, asset, opts) : checkSsh(engine, asset, opts)),
  };
}
