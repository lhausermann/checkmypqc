import type { Asset, EvidenceLevel, Observation, ProgressEvent } from "../types";

export interface CheckOptions {
  signal: AbortSignal;
  onProgress?: (e: ProgressEvent) => void;
}

/** Protocol code is isolated from the UI behind this interface (PRD §7). */
export interface CheckAdapter {
  /** "live": Direct Sockets on this device. "remote": the checkmypqc.com checker. */
  kind: "live" | "remote";
  /** Evidence levels this adapter can produce. */
  evidenceLevels: EvidenceLevel[];
  check(asset: Asset, opts: CheckOptions): Promise<Observation>;
}

export type Capability =
  | { status: "live"; adapter: CheckAdapter }
  | { status: "remote"; adapter: CheckAdapter }
  /** The private app running somewhere without Direct Sockets. */
  | { status: "unavailable"; reason: "no-direct-sockets" | "no-engine" };
