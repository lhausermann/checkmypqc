// Sources for the "migration is underway" page. Every entry was read on CHECKED_ON;
// `secondary` marks entries whose original could not be fetched (see docs/sources.md).
export const CHECKED_ON = "2026-12-03";

export interface MigrationItem {
  key: string;
  issuer: string;
  date: string;
  url: string;
  secondary?: boolean;
  /** When we read it, if later than CHECKED_ON. */
  checked?: string;
}

export const MIGRATION: { group: "groupStandards" | "groupUs" | "groupEurope" | "groupOther"; items: MigrationItem[] }[] = [
  {
    group: "groupStandards",
    items: [
      { key: "nistFips", issuer: "NIST", date: "2024-08-13", url: "https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards" },
      { key: "nistHqc", issuer: "NIST", date: "2025-03-11", url: "https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption" },
      { key: "nistTransitions", issuer: "NIST", date: "2026-12-30", url: "https://csrc.nist.gov/projects/crypto-transitions/timelines", checked: "2027-01-02" },
      { key: "nistIr8547", issuer: "NIST IR 8547", date: "2026-10-27", url: "https://csrc.nist.gov/pubs/ir/8547/final" },
    ],
  },
  {
    group: "groupUs",
    items: [
      { key: "usgFollowUp", issuer: "ODNI · ONCD · NSA · CISA · NIST", date: "2026-12-30", url: "https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4687735/usg-follow-up-joint-statement-on-post-quantum-cryptography/" },
      { key: "nsa", issuer: "NSA", date: "2026-12-02", url: "https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF" },
      { key: "usEo", issuer: "The White House", date: "2026-06-22", url: "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/" },
      { key: "omb", issuer: "OMB M-26-15", date: "2026-06-24", url: "https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf" },
      { key: "cisa", issuer: "CISA · NSA · NIST", date: "2023-08-21", url: "https://www.cisa.gov/resources-tools/resources/quantum-readiness-migration-post-quantum-cryptography" },
    ],
  },
  {
    group: "groupEurope",
    items: [
      { key: "anssiEcc", issuer: "ANSSI (France)", date: "2026-12-18", url: "https://cyber.gouv.fr/actualites/courbes-elliptiques-et-transition-post-quantique/", checked: "2027-01-02" },
      { key: "ncscStatement", issuer: "NCSC (UK)", date: "2026-12-30", url: "https://www.ncsc.gov.uk/news/statement-on-algorithms-requiring-post-quantum-cryptography-migration", checked: "2027-01-02" },
      { key: "eu", issuer: "EU NIS Cooperation Group", date: "2025-06-23", url: "https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography" },
      { key: "ncsc", issuer: "NCSC (UK)", date: "2025-03-20", url: "https://www.ncsc.gov.uk/guidance/pqc-migration-timelines" },
      { key: "anssi", issuer: "ANSSI (France)", date: "2024-01-15", url: "https://messervices.cyber.gouv.fr/guides/avis-de-lanssi-sur-la-migration-vers-la-cryptographie-post-quantique-0" },
      { key: "de", issuer: "BMI · BSI (Germany)", date: "2026-10-12", url: "https://www.it-daily.net/shortnews/post-quanten-kryptografie-leitlinie", secondary: true },
    ],
  },
  {
    group: "groupOther",
    items: [
      { key: "asdCurves", issuer: "ASD (Australia)", date: "2026-12-31", url: "https://www.cyber.gov.au/blog/moving-away-from-weakened-cryptographic-algorithms", checked: "2027-01-02" },
    ],
  },
];
