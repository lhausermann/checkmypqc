export type Protocol = "tls" | "ssh";

export interface Asset {
  /** Opaque local id, never derived from the hostname (keeps names out of URLs). */
  id: string;
  /** Dedup key: protocol + normalised host + port + SNI. */
  key: string;
  protocol: Protocol;
  /** ASCII (punycode) hostname or IP literal; IPv6 without brackets. */
  host: string;
  port: number;
  /** TLS server name; undefined for IP literals and SSH. */
  sni?: string;
  label?: string;
  createdAt: string;
}

export type AssetInput = Omit<Asset, "id" | "createdAt">;

export type Verdict = "pqc_used" | "pqc_supported" | "classical" | "experimental" | "unknown";
export type EvidenceLevel = "imported" | "advertised" | "capability" | "completed";

export interface Classification {
  verdict: Verdict;
  reason: string;
  evidence_level?: EvidenceLevel;
  pq_algorithms: string[];
  draft_algorithms: string[];
  classical_algorithms: string[];
  unrecognised_algorithms: string[];
  /** TLS: group a browser-like client negotiated (from the browser-like probe), when known. */
  browser_group?: string;
}

export type TlsResult = "completed" | "retry" | "rejected" | "not_tls13" | "malformed" | "error";

export interface TlsOutcome {
  group: string;
  code?: number;
  result: TlsResult;
  selected_group?: string;
  cipher_suite?: string;
  signature_scheme?: string;
  certificates?: number;
  alert?: string;
  detail?: string;
}

export interface SshOutcome {
  result: "advertised" | "not_ssh" | "malformed";
  banner?: string;
  kex_algorithms: string[];
  host_key_algorithms: string[];
  negotiated_kex?: string;
  detail?: string;
}

export type ErrorCode =
  | "timeout" | "silent" | "unreachable" | "refused" | "dns" | "cancelled" | "malformed" | "unavailable" | "internal"
  // Online checker refusals
  | "rate_limited" | "busy" | "port_not_allowed" | "not_public" | "invalid_host" | "network";

export interface Observation {
  id: string;
  assetId: string;
  observedAt: string; // UTC ISO-8601
  method: "live" | "remote" | "imported";
  engineVersion: string;
  registryVersion: string;
  probeProfile: string;
  endpoint?: string;
  tls?: TlsOutcome[];
  ssh?: SshOutcome;
  classification: Classification;
  error?: { code: ErrorCode; message?: string };
  /** Hex excerpt of server bytes, ≤16 KB total. */
  excerpt?: string;
}

export interface ProgressEvent {
  step: "connecting" | "probing" | "done";
  group?: string;
  result?: string;
}
