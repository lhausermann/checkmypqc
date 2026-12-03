// Online checker: the website sends {protocol, host, port} to /api/check on its own origin.
// The server runs the same Rust engine, keeps nothing, and returns the observation.
import { CheckError } from "./live";
import type { CheckAdapter } from "./types";
import type { ErrorCode, Observation } from "../types";

/** Ports the online checker accepts (must match server/src/guard.rs DEFAULT_PORTS). */
export const REMOTE_PORTS = [443, 4443, 8443, 9443, 22, 2022, 2222];
const REQUEST_TIMEOUT_MS = 45_000;

const REFUSALS: ErrorCode[] = ["rate_limited", "busy", "port_not_allowed", "not_public", "invalid_host"];

export const remoteAdapter: CheckAdapter = {
  kind: "remote",
  evidenceLevels: ["completed", "capability", "advertised"],
  async check(asset, { signal, onProgress }) {
    if (!REMOTE_PORTS.includes(asset.port)) throw new CheckError("port_not_allowed");
    onProgress?.({ step: "connecting" });
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch("/api/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ protocol: asset.protocol, host: asset.host, port: asset.port }),
        signal: AbortSignal.any([signal, timeout]),
        referrerPolicy: "no-referrer",
        cache: "no-store",
        credentials: "omit",
      });
    } catch {
      if (signal.aborted) throw new CheckError("cancelled");
      throw new CheckError(timeout.aborted ? "timeout" : "network");
    }
    const body = (await res.json().catch(() => null)) as (Partial<Observation> & { error?: unknown }) | null;
    if (!res.ok || !body) {
      const code = typeof body?.error === "string" && REFUSALS.includes(body.error as ErrorCode) ? (body.error as ErrorCode) : "network";
      throw new CheckError(code);
    }
    onProgress?.({ step: "done" });
    return { ...(body as Observation), id: crypto.randomUUID(), assetId: asset.id, method: "remote" };
  },
};
