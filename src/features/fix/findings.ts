// What the UI needs to know about each finding id the engine emits (engine/src/findings.rs).
// Texts are in the locale files under `finding.<ID>.title` and `finding.<ID>.body`.
import type { Finding, Protocol, Severity } from "@/core/types";

/** Which configuration fixes a finding: "transition" (post-quantum preferred, classical kept) or
 * "require" (post-quantum only). null: nothing to configure. */
export type FixMode = "transition" | "require" | null;

/** Chrome's announcement that it intends to stop trusting P-256 CA keys on 15 March 2027. */
export const CHROME_P256 = "https://blog.google/security/keeping-https-connections-safe-in-chrome/";

/** US government joint statement (30 December 2026): migrate away from P-256, Ed25519 and other curves except P-384/P-521. */
export const USG_FOLLOWUP = "https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4687735/usg-follow-up-joint-statement-on-post-quantum-cryptography/";

/** Sources several findings share, shown after a finding's own source. Labels: `findingSource.<key>`. */
export const SHARED_SOURCES = {
  nist: "https://csrc.nist.gov/projects/crypto-transitions/timelines",
  anssi: "https://cyber.gouv.fr/actualites/courbes-elliptiques-et-transition-post-quantique/",
} as const;
export type SharedSource = keyof typeof SHARED_SOURCES;

/** Where the deadlines behind the findings are drawn together. */
export const TIMELINE_PATH = "/learn/timeline";

/** `source`: the primary source a finding rests on, linked from the result (label `finding.<ID>.source`).
 * `also`: shared sources that back it too; a European reader gets ANSSI next to NIST. */
export const FINDINGS: Record<string, { protocol: Protocol; severity: Severity; fix: FixMode; source?: string; also?: SharedSource[] }> = {
  "CMP-TLS-KX-CLASSICAL": { protocol: "tls", severity: "high", fix: "transition", also: ["anssi", "nist"] },
  "CMP-TLS-NO-TLS13": { protocol: "tls", severity: "high", fix: "transition" },
  "CMP-TLS-KX-DRAFT-ONLY": { protocol: "tls", severity: "high", fix: "transition" },
  "CMP-TLS-KX-NOT-PREFERRED": { protocol: "tls", severity: "high", fix: "transition" },
  "CMP-TLS-KX-BROWSER-REFUSED": { protocol: "tls", severity: "medium", fix: "transition" },
  "CMP-TLS-KX-DRAFT-ENABLED": { protocol: "tls", severity: "low", fix: "transition" },
  "CMP-TLS-TLS12-ACCEPTED": { protocol: "tls", severity: "low", fix: "require" },
  "CMP-TLS-KX-NOT-COMPLETED": { protocol: "tls", severity: "info", fix: null },
  "CMP-SSH-KX-CLASSICAL": { protocol: "ssh", severity: "high", fix: "transition", also: ["anssi", "nist"] },
  "CMP-SSH-KX-DRAFT-ONLY": { protocol: "ssh", severity: "high", fix: "transition" },
  "CMP-SSH-KX-NO-MLKEM": { protocol: "ssh", severity: "low", fix: "transition" },
  "CMP-SSH-KX-UNRECOGNISED": { protocol: "ssh", severity: "info", fix: null },
  // Certificates: the fix is a new certificate from the CA, not a server setting, so no stack guide.
  "CMP-TLS-CERT-CA-P256": { protocol: "tls", severity: "high", fix: null, source: CHROME_P256, also: ["nist", "anssi"] },
  "CMP-TLS-CERT-CA-P256-LIKELY": { protocol: "tls", severity: "medium", fix: null, source: CHROME_P256, also: ["nist", "anssi"] },
  "CMP-TLS-CERT-LEAF-P256": { protocol: "tls", severity: "high", fix: null, source: USG_FOLLOWUP, also: ["nist", "anssi"] },
  "CMP-TLS-CERT-LEAF-ED25519": { protocol: "tls", severity: "high", fix: null, source: USG_FOLLOWUP, also: ["nist", "anssi"] },
  "CMP-TLS-CERT-LEAF-RSA-UNDER-3072": { protocol: "tls", severity: "low", fix: null, source: SHARED_SOURCES.anssi, also: ["nist"] },
  // The fix is a new host key, shown in the OpenSSH guide; not a key exchange mode.
  "CMP-SSH-HOSTKEY-EC": { protocol: "ssh", severity: "high", fix: null, source: USG_FOLLOWUP, also: ["nist", "anssi"] },
  // Legacy algorithms the statement asks to mitigate immediately. The transition config's
  // KexAlgorithms line leaves group1 out.
  "CMP-SSH-HOSTKEY-DSA": { protocol: "ssh", severity: "high", fix: null, source: USG_FOLLOWUP, also: ["nist"] },
  "CMP-SSH-KX-WEAK-DH": { protocol: "ssh", severity: "high", fix: "transition", source: USG_FOLLOWUP, also: ["nist"] },
};

export const FINDING_IDS = Object.keys(FINDINGS);

/** Which configurations to show for a set of findings, in order. */
export function fixModes(findings: Finding[]): ("transition" | "require")[] {
  const modes = new Set(findings.map((f) => FINDINGS[f.id]?.fix).filter((m): m is "transition" | "require" => !!m));
  return (["transition", "require"] as const).filter((m) => modes.has(m));
}
