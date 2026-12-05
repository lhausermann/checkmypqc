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
  /** Bytes to send after a feed (SSH: the ML-KEM exchange). */
  outgoing?(): Uint8Array;
  /** True when eof() would give a usable result if the server goes quiet (SSH, after KEXINIT). */
  hasResult?(): boolean;
}

/** Once any probe of a check has had an answer, the others get this much longer before they count
 * as silent (some servers never answer an offer they don't support). Same as the hosted checker. */
export const GRACE_AFTER_ANSWER_MS = 3_000;

/** Shared by the probes of one check. */
export class AnswerSignal {
  private resolve!: () => void;
  readonly answered = new Promise<void>((r) => (this.resolve = r));
  mark() {
    this.resolve();
  }
}

/** One TCP connection: send the probe's first flight, feed replies until it is done. */
async function converse(
  asset: Asset,
  probe: Conversation,
  signal: AbortSignal,
  answers?: AnswerSignal,
): Promise<{ outcome: unknown; endpoint: string; received: Uint8Array }> {
  if (signal.aborted) throw new CheckError("cancelled");
  const socket = new TCPSocket(asset.host, asset.port, { noDelay: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const received: Uint8Array[] = [];
  let receivedLen = 0;
  const cleanup = () => {
    clearTimeout(timer);
    clearTimeout(graceTimer);
    signal.removeEventListener("abort", onAbort);
    socket.close().catch(() => {});
  };
  let rejectRun: (e: CheckError) => void = () => {};
  let resolveRun: (v: { outcome: unknown; endpoint: string; received: Uint8Array }) => void = () => {};
  let connected = false;
  let endpoint = "";
  const onAbort = () => rejectRun(new CheckError("cancelled"));
  signal.addEventListener("abort", onAbort);

  // Out of time: before connecting it is a timeout; after, the server stayed silent. An SSH probe that
  // already read the KEXINIT still has a result.
  const giveUp = () => {
    if (connected && probe.hasResult?.()) {
      resolveRun({ outcome: JSON.parse(probe.eof()).outcome, endpoint, received: concat(received) });
    } else {
      rejectRun(new CheckError(connected ? "silent" : "timeout"));
    }
  };

  const run = new Promise<{ outcome: unknown; endpoint: string; received: Uint8Array }>((resolve, reject) => {
    rejectRun = reject;
    resolveRun = resolve;
    timer = setTimeout(giveUp, ATTEMPT_TIMEOUT_MS);
    answers?.answered.then(() => {
      graceTimer = setTimeout(giveUp, GRACE_AFTER_ANSWER_MS);
    });
    (async () => {
      const { readable, writable, remoteAddress, remotePort } = await socket.opened;
      connected = true;
      endpoint = `${remoteAddress.includes(":") ? `[${remoteAddress}]` : remoteAddress}:${remotePort}`;
      const writer = writable.getWriter();
      await writer.write(probe.hello);
      const reader = readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done || !value) {
            resolve({ outcome: JSON.parse(probe.eof()).outcome, endpoint, received: concat(received) });
            return;
          }
          answers?.mark();
          if (receivedLen < PER_PROBE_EXCERPT_BYTES) {
            received.push(value.slice(0, PER_PROBE_EXCERPT_BYTES - receivedLen));
            receivedLen += value.length;
          }
          const step = JSON.parse(probe.feed(value)) as { done: boolean; outcome?: unknown };
          if (step.done) {
            resolve({ outcome: step.outcome, endpoint, received: concat(received) });
            return;
          }
          const out = probe.outgoing?.();
          if (out && out.length > 0) await writer.write(out);
        }
      } finally {
        reader.releaseLock();
        writer.releaseLock();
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
    probeProfile: asset.protocol === "tls" ? "tls-v3-browser-groups-tls12" : "ssh-v2-kexinit-mlkem",
  };
}

async function checkTls(engine: Engine, asset: Asset, opts: CheckOptions): Promise<Observation> {
  let endpoint: string | undefined;
  let lastError: CheckError | undefined;
  const answers = new AnswerSignal();
  // One connection per probe, in parallel, like the hosted checker: the browser-like probe, each
  // group alone, then TLS 1.2. Silent probes stop GRACE_AFTER_ANSWER_MS after the first answer.
  const results = await Promise.all(
    engine.tlsProbePlan().map(async (group) => {
      opts.onProgress?.({ step: "probing", group });
      const p = engine.newTlsProbe(asset.sni ?? "", group);
      try {
        const r = await converse(asset, { hello: p.clientHello(), feed: (d) => p.feed(d), eof: () => p.eof() }, opts.signal, answers);
        const outcome = r.outcome as TlsOutcome;
        endpoint ??= r.endpoint;
        opts.onProgress?.({ step: "probing", group, result: outcome.result });
        return { group, outcome, received: r.received };
      } catch (e) {
        const err = mapSocketError(e);
        if (err.code === "cancelled") throw err;
        lastError = err;
        opts.onProgress?.({ step: "probing", group, result: "error" });
        return { group, outcome: { group, result: "error", detail: err.code } as TlsOutcome, received: new Uint8Array() };
      } finally {
        p.free();
      }
    }),
  );
  const probes = results.map((r) => r.outcome);
  let excerpt = "";
  for (const r of results) {
    if (r.received.length && excerpt.length < MAX_EXCERPT_HEX) excerpt += `# ${r.group}\n${hex(r.received)}\n`;
  }
  const ok = probes.filter((p) => p.result !== "error");
  const error = ok.length === 0 && lastError ? { code: lastError.code, message: lastError.message } : undefined;
  const classification = engine.classify(
    JSON.stringify({
      protocol: "tls",
      probes: ok.map(({ group, result, selected_group, certificate_chain }) => ({ group, result, selected_group, certificate_chain })),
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
    const r = await converse(
      asset,
      { hello: p.clientHello(), feed: (d) => p.feed(d), eof: () => p.eof(), outgoing: () => p.outgoing(), hasResult: () => p.hasResult() },
      opts.signal,
    );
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
