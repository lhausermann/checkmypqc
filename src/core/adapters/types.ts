import type { Asset, EvidenceLevel, Observation, ProgressEvent } from "../types";

export interface CheckOptions {
  signal: AbortSignal;
  onProgress?: (e: ProgressEvent) => void;
}

/** Protocol code is isolated from the UI behind this interface (PRD §7). */
export interface CheckAdapter {
  kind: "live";
  /** Evidence levels this adapter can produce. */
  evidenceLevels: EvidenceLevel[];
  check(asset: Asset, opts: CheckOptions): Promise<Observation>;
}

export type Capability =
  | { status: "live"; adapter: CheckAdapter }
  /** Running as the website, or in a browser without Direct Sockets. */
  | { status: "unavailable"; reason: "website" | "no-direct-sockets" | "no-engine" };
