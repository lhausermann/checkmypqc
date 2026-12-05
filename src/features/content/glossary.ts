// Glossary terms and FAQ entries for the static answer pages (scripts/static-pages.ts) and the
// AEO question list (docs/aeo.md). Texts are in the locale files: `glossary.<id>.term|def` and
// `faq.<id>.q|a`. Each term links its primary source, like every claim on the site.

export interface Term {
  id: string;
  source: string;
  /** Related glossary terms, fix guides (`fix:<stack>`) or findings (`finding:<ID>`). */
  related: string[];
}

export const TERMS: Term[] = [
  { id: "x25519mlkem768", source: "https://www.rfc-editor.org/rfc/rfc10024", related: ["ml-kem", "hybrid-key-exchange", "tls-1-3", "fix:nginx"] },
  { id: "ml-kem", source: "https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards", related: ["x25519mlkem768", "mlkem768x25519-sha256", "cnsa-2"] },
  { id: "hybrid-key-exchange", source: "https://www.rfc-editor.org/rfc/rfc10024", related: ["x25519mlkem768", "mlkem768x25519-sha256", "harvest-now-decrypt-later"] },
  { id: "harvest-now-decrypt-later", source: "https://www.ncsc.gov.uk/guidance/pqc-migration-timelines", related: ["hybrid-key-exchange", "x25519mlkem768", "finding:CMP-TLS-KX-CLASSICAL"] },
  { id: "mlkem768x25519-sha256", source: "https://www.rfc-editor.org/rfc/rfc10042", related: ["sntrup761x25519-sha512", "ml-kem", "fix:openssh"] },
  { id: "sntrup761x25519-sha512", source: "https://www.openssh.org/pq.html", related: ["mlkem768x25519-sha256", "finding:CMP-SSH-KX-NO-MLKEM", "fix:openssh"] },
  { id: "p256-ca-distrust", source: "https://blog.google/security/keeping-https-connections-safe-in-chrome/", related: ["finding:CMP-TLS-CERT-CA-P256", "merkle-tree-certificates", "finding:CMP-TLS-CERT-LEAF-P256"] },
  { id: "cnsa-2", source: "https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF", related: ["ml-kem", "finding:CMP-TLS-KX-BROWSER-REFUSED"] },
  { id: "merkle-tree-certificates", source: "https://datatracker.ietf.org/doc/draft-ietf-plants-merkle-tree-certs/", related: ["p256-ca-distrust", "x25519mlkem768"] },
  { id: "tls-1-3", source: "https://www.rfc-editor.org/rfc/rfc9846", related: ["x25519mlkem768", "finding:CMP-TLS-TLS12-ACCEPTED", "finding:CMP-TLS-NO-TLS13"] },
];

/** FAQ entries in display order; also the 20 questions tracked in docs/aeo.md. */
export const FAQ_IDS = Array.from({ length: 20 }, (_, i) => `q${i + 1}`);
