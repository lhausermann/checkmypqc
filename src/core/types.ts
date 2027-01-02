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

export type Severity = "high" | "medium" | "low" | "info";

/** Something to fix, with a stable identifier (engine/src/findings.rs). */
export interface Finding {
  id: string;
  severity: Severity;
}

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
  /** TLS: whether a TLS 1.2-only client is still accepted (classical fallback), when tested. */
  tls12_accepted?: boolean;
  /** TLS: whether a CNSA 2.0 key exchange (ML-KEM-1024) is accepted, when the probes say so clearly. */
  cnsa2_accepted?: boolean;
  /** TLS: the CNSA 2.0 group accepted (SecP384r1MLKEM1024 or MLKEM1024). */
  cnsa2_group?: string;
  /** SSH: post-quantum host key types the server offers (ML-DSA or SLH-DSA, hybrids included). */
  ssh_pq_host_keys?: string[];
  /** Most severe first. Absent on observations made before engine 0.4. */
  findings?: Finding[];
}

export type TlsResult = "completed" | "retry" | "rejected" | "not_tls13" | "accepted" | "malformed" | "error";

/** One certificate the server sent: key and signature algorithm, as read by the engine. */
export interface CertInfo {
  key: string;
  signature: string;
  pq?: boolean;
}

export interface TlsOutcome {
  group: string;
  code?: number;
  result: TlsResult;
  selected_group?: string;
  cipher_suite?: string;
  signature_scheme?: string;
  certificates?: number;
  certificate_chain?: CertInfo[];
  alert?: string;
  detail?: string;
}

export interface SshOutcome {
  result: "advertised" | "exchanged" | "not_ssh" | "malformed";
  banner?: string;
  kex_algorithms: string[];
  host_key_algorithms: string[];
  negotiated_kex?: string;
  /** What each OpenSSH generation and a classical-only client would negotiate. */
  client_outcomes?: { client: string; kex?: string }[];
  /** OpenSSH version from the banner (a hint only). */
  openssh_version?: string;
  /** Host key type the server used when it answered the ML-KEM exchange. */
  exchange_host_key?: string;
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
