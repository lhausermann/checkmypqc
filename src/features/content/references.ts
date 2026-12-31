// Primary sources behind what the site says, shown on Learn → References and in /llms/references.md.
// Each entry's one-line description is translated under `refs.<id>` in the locale files.
// Only sources we read ourselves go here; see docs/sources.md for the full audit trail.

export const REFERENCE_GROUPS = ["browsers", "certificates", "ssh", "standards", "software", "guidance", "context"] as const;
export type ReferenceGroup = (typeof REFERENCE_GROUPS)[number];

export interface Reference {
  id: string;
  group: ReferenceGroup;
  /** The source's own title, not translated. */
  title: string;
  publisher: string;
  /** Publication or last-update date, YYYY-MM-DD, when the source states one. Living pages have none. */
  date?: string;
  url: string;
}

export const REFERENCES: Reference[] = [
  {
    id: "chromeP256",
    group: "browsers",
    title: "Keeping HTTPS connections safe in Chrome",
    publisher: "Google Chrome Security Team",
    date: "2026-12-03",
    url: "https://blog.google/security/keeping-https-connections-safe-in-chrome/",
  },
  {
    id: "mozillaPq",
    group: "browsers",
    title: "Accelerating our post-quantum transition",
    publisher: "Mozilla (Dennis Jackson, John Schanck)",
    date: "2026-12-03",
    url: "https://blog.mozilla.org/en/mozilla/post-quantum-transition/",
  },
  {
    id: "chromeQuantumHttps",
    group: "browsers",
    title: "Cultivating a robust and efficient quantum-safe HTTPS",
    publisher: "Google Chrome Security Team",
    date: "2026-02-27",
    url: "https://blog.google/security/cultivating-a-robust-and-efficient-quantum-safe-https/",
  },
  {
    id: "chromeRootPolicy",
    group: "browsers",
    title: "Chrome Root Program Policy, version 1.8",
    publisher: "Google Chrome",
    date: "2026-02-05",
    url: "https://googlechrome.github.io/chromerootprogram/crp/policy",
  },
  {
    id: "mtc",
    group: "browsers",
    title: "Merkle Tree Certificates (draft-ietf-plants-merkle-tree-certs)",
    publisher: "IETF",
    url: "https://datatracker.ietf.org/doc/draft-ietf-plants-merkle-tree-certs/",
  },
  {
    id: "certbot511",
    group: "certificates",
    title: "Certbot 5.11.0 release notes",
    publisher: "Certbot (EFF)",
    date: "2026-12-09",
    url: "https://github.com/certbot/certbot/releases/tag/v5.11.0",
  },
  {
    id: "amazonTrustRepo",
    group: "certificates",
    title: "Amazon Trust Services repository",
    publisher: "Amazon Trust Services",
    url: "https://www.amazontrust.com/repository",
  },
  {
    id: "acmTrustStores",
    group: "certificates",
    title: "AWS Certificate Manager best practices: custom trust stores and certificate pinning",
    publisher: "Amazon Web Services",
    url: "https://docs.aws.amazon.com/acm/latest/userguide/acm-bestpractices.html#best-practices-custom-trust-stores",
  },
  {
    id: "acmKeyAlgorithm",
    group: "certificates",
    title: "Use condition keys with ACM",
    publisher: "Amazon Web Services",
    url: "https://docs.aws.amazon.com/acm/latest/userguide/acm-conditions.html",
  },
  {
    id: "acmCaa",
    group: "certificates",
    title: "AWS Certificate Manager setup: configure a CAA record",
    publisher: "Amazon Web Services",
    url: "https://docs.aws.amazon.com/acm/latest/userguide/setup.html#setup-caa",
  },
  {
    id: "opensshPq",
    group: "ssh",
    title: "Post-Quantum Cryptography",
    publisher: "OpenSSH",
    url: "https://www.openssh.org/pq.html",
  },
  {
    id: "openssh101",
    group: "ssh",
    title: "OpenSSH 10.1 release notes",
    publisher: "OpenSSH",
    url: "https://www.openssh.org/txt/release-10.1",
  },
  {
    id: "rfc10042",
    group: "ssh",
    title: "RFC 10042: ML-KEM hybrid key exchange for SSH",
    publisher: "IETF",
    url: "https://www.rfc-editor.org/rfc/rfc10042",
  },
  {
    id: "fips203",
    group: "standards",
    title: "NIST releases first 3 finalized post-quantum encryption standards (FIPS 203, 204, 205)",
    publisher: "NIST",
    date: "2024-08-13",
    url: "https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards",
  },
  {
    id: "rfc10024",
    group: "standards",
    title: "RFC 10024: Hybrid ECDHE-MLKEM key agreement for TLS 1.3",
    publisher: "IETF",
    url: "https://www.rfc-editor.org/rfc/rfc10024",
  },
  {
    id: "tlsMlkem",
    group: "standards",
    title: "ML-KEM post-quantum key agreement for TLS 1.3 (draft-ietf-tls-mlkem)",
    publisher: "IETF",
    url: "https://datatracker.ietf.org/doc/draft-ietf-tls-mlkem/",
  },
  {
    id: "ianaGroups",
    group: "standards",
    title: "TLS Supported Groups registry",
    publisher: "IANA",
    url: "https://www.iana.org/assignments/tls-parameters/tls-parameters.xhtml#tls-parameters-8",
  },
  {
    id: "openssl35",
    group: "software",
    title: "OpenSSL 3.5 release notes",
    publisher: "OpenSSL",
    date: "2025-04-08",
    url: "https://openssl-library.org/news/openssl-3.5-notes/",
  },
  {
    id: "csaCisos",
    group: "guidance",
    title: "Calm in the Transition to Post-Quantum Cryptography",
    publisher: "Cloud Security Alliance CISO community",
    date: "2026-12-06",
    url: "https://cloudsecurityalliance.org/pqc-cisos",
  },
  {
    id: "anthropicOpenaiCrypto",
    group: "guidance",
    title: "Joint statement from Anthropic and OpenAI on recent advances in cryptography",
    publisher: "Anthropic and OpenAI",
    date: "2026-12-05",
    url: "https://www.anthropic.com/news/joint-statement-cryptography",
  },
  {
    id: "googleCloudEnterprise",
    group: "guidance",
    title: "Moving to post-quantum cryptography: How enterprises can prepare now",
    publisher: "Google Cloud (Chris Betz, CISO)",
    date: "2026-12-04",
    url: "https://cloud.google.com/blog/products/identity-security/moving-to-post-quantum-cryptography-how-enterprises-can-prepare-now",
  },
  {
    id: "ecdlpLive",
    group: "software",
    title: "ecdlp.live: daily elliptic curve speedrun leaderboard and canary",
    publisher: "cryptography.consulting",
    url: "https://ecdlp.live/",
  },
  {
    id: "usgFollowUp",
    group: "guidance",
    title: "USG Follow-Up Joint Statement on Post-Quantum Cryptography",
    publisher: "ODNI, ONCD, NSA, CISA and NIST",
    date: "2026-12-30",
    url: "https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4687735/usg-follow-up-joint-statement-on-post-quantum-cryptography/",
  },
  {
    id: "nsaPressDec2",
    group: "guidance",
    title: "NSA Advises Immediate Transition to Post-Quantum Cryptography to Protect National Security Systems",
    publisher: "NSA",
    date: "2026-12-02",
    url: "https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/",
  },
  {
    id: "nsaImmediate",
    group: "guidance",
    title: "Immediate Actions to Push Toward Post-Quantum (Cybersecurity Advisory PP-26-4956)",
    publisher: "NSA",
    date: "2026-12-02",
    url: "https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF",
  },
  {
    id: "nistIr8547",
    group: "guidance",
    title: "NIST IR 8547: Transition to Post-Quantum Cryptography Standards",
    publisher: "NIST",
    date: "2026-10-27",
    url: "https://csrc.nist.gov/pubs/ir/8547/final",
  },
  {
    id: "euRoadmap",
    group: "guidance",
    title: "A Coordinated Implementation Roadmap for the Transition to Post-Quantum Cryptography",
    publisher: "European Commission",
    date: "2025-06-23",
    url: "https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography",
  },
  {
    id: "ncsc",
    group: "guidance",
    title: "Timelines for migration to post-quantum cryptography",
    publisher: "NCSC (UK)",
    date: "2025-03-20",
    url: "https://www.ncsc.gov.uk/guidance/pqc-migration-timelines",
  },
  {
    id: "anssi",
    group: "guidance",
    title: "Avis de l'ANSSI sur la migration vers la cryptographie post-quantique",
    publisher: "ANSSI (France)",
    date: "2024-01-15",
    url: "https://messervices.cyber.gouv.fr/guides/avis-de-lanssi-sur-la-migration-vers-la-cryptographie-post-quantique-0",
  },
  {
    id: "cisa",
    group: "guidance",
    title: "Quantum-Readiness: Migration to Post-Quantum Cryptography",
    publisher: "CISA, NSA, NIST",
    date: "2023-08-21",
    url: "https://www.cisa.gov/resources-tools/resources/quantum-readiness-migration-post-quantum-cryptography",
  },
  {
    id: "grubbsEssay",
    group: "context",
    title: "Un cri de cœur chiffré: why restricting LLM usage for cryptography research is bad",
    publisher: "Paul Grubbs",
    date: "2026-12-08",
    url: "https://web.eecs.umich.edu/~paulgrub/essay.html",
  },
];
