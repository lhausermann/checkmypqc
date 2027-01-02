// Data for the Learn / Timeline page: the deadline ruler and the "who accepts what" matrix.
// Every date and status comes from a source we read ourselves (docs/sources.md); texts are under
// `timeline.*` in the locale files.

/** Where the ruler starts and ends. */
export const RULER_FROM = "2026-07-01";
export const RULER_TO = "2036-12-31";

export interface Milestone {
  /** ISO date of the milestone (end of year when the source says "by 2030"). */
  date: string;
  /** Text under `timeline.m.<key>`. */
  key: string;
}

export interface Lane {
  /** Label under `timeline.lane.<key>`. */
  key: string;
  url: string;
  milestones: Milestone[];
  /** Reported by secondary sources only (see migration.ts). */
  secondary?: boolean;
}

export const LANES: Lane[] = [
  {
    key: "nist",
    url: "https://csrc.nist.gov/projects/crypto-transitions/timelines",
    milestones: [
      { date: "2026-12-30", key: "nistEccDeprecated" },
      { date: "2027-12-31", key: "nistEccDisallowed" },
      { date: "2029-01-01", key: "nistRsaDeprecated" },
      { date: "2032-12-31", key: "nistAllDisallowed" },
    ],
  },
  {
    key: "chrome",
    url: "https://blog.google/security/keeping-https-connections-safe-in-chrome/",
    milestones: [{ date: "2027-03-15", key: "chromeP256" }],
  },
  {
    key: "us",
    url: "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/",
    milestones: [
      { date: "2030-12-31", key: "usKex" },
      { date: "2031-12-31", key: "usSig" },
      { date: "2035-12-31", key: "usFull" },
    ],
  },
  {
    key: "eu",
    url: "https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography",
    milestones: [
      { date: "2026-12-31", key: "euRoadmaps" },
      { date: "2030-12-31", key: "euHigh" },
      { date: "2035-12-31", key: "euMedium" },
    ],
  },
  {
    key: "anssi",
    url: "https://cyber.gouv.fr/actualites/courbes-elliptiques-et-transition-post-quantique/",
    milestones: [{ date: "2026-12-18", key: "anssiNow" }],
  },
  {
    key: "de",
    url: "https://www.it-daily.net/shortnews/post-quanten-kryptografie-leitlinie",
    secondary: true,
    milestones: [
      { date: "2030-12-31", key: "deHigh" },
      { date: "2035-12-31", key: "deMost" },
    ],
  },
  {
    key: "uk",
    url: "https://www.ncsc.gov.uk/guidance/pqc-migration-timelines",
    milestones: [
      { date: "2028-12-31", key: "ukDiscovery" },
      { date: "2031-01-01", key: "ukPriority" },
      { date: "2035-12-31", key: "ukAll" },
    ],
  },
  {
    key: "asd",
    url: "https://www.cyber.gov.au/blog/moving-away-from-weakened-cryptographic-algorithms",
    milestones: [{ date: "2026-12-31", key: "asdNow" }],
  },
];

/** A cell of the matrix; label under `timeline.status.<status>`. */
export type Status = "ok" | "transition" | "interim" | "until2028" | "deprecated" | "disallowed" | "leave" | "leaveNow" | "below" | "notCnsa2" | "none";

export const STATUS_TONE: Record<Status, "ok" | "neutral" | "warn" | "outline"> = {
  ok: "ok",
  transition: "neutral",
  interim: "neutral",
  until2028: "neutral",
  deprecated: "warn",
  disallowed: "warn",
  leave: "warn",
  leaveNow: "warn",
  below: "warn",
  notCnsa2: "warn",
  none: "outline",
};

/** Matrix columns: who says it. Label under `timeline.col.<key>`. */
export const COLUMNS = [
  { key: "nist", url: "https://csrc.nist.gov/projects/crypto-transitions/timelines" },
  { key: "nsa", url: "https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF" },
  { key: "anssi", url: "https://cyber.gouv.fr/actualites/courbes-elliptiques-et-transition-post-quantique/" },
  { key: "asd", url: "https://www.cyber.gov.au/blog/moving-away-from-weakened-cryptographic-algorithms" },
] as const;
export type Column = (typeof COLUMNS)[number]["key"];

export interface Row {
  /** Algorithm name as written in configurations; use under `timeline.use.<use>`. */
  name: string;
  use: "tlsKx" | "sshKx" | "kx" | "sig" | "kxSig" | "certSig" | "legacySig" | "legacyKx";
  cells: Record<Column, Status>;
  /** What the checker reports: a finding id, or "pass" (no finding). */
  check: string;
}

export const ROWS: Row[] = [
  { name: "SecP384r1MLKEM1024", use: "tlsKx", cells: { nist: "ok", nsa: "ok", anssi: "ok", asd: "none" }, check: "pass" },
  { name: "X25519MLKEM768", use: "tlsKx", cells: { nist: "ok", nsa: "notCnsa2", anssi: "transition", asd: "none" }, check: "pass" },
  { name: "mlkem768x25519-sha256", use: "sshKx", cells: { nist: "ok", nsa: "notCnsa2", anssi: "transition", asd: "none" }, check: "pass" },
  { name: "X25519", use: "kx", cells: { nist: "deprecated", nsa: "leave", anssi: "below", asd: "leave" }, check: "CMP-TLS-KX-CLASSICAL" },
  { name: "P-256", use: "kxSig", cells: { nist: "deprecated", nsa: "leave", anssi: "below", asd: "leave" }, check: "CMP-TLS-CERT-LEAF-P256" },
  { name: "Ed25519", use: "sig", cells: { nist: "deprecated", nsa: "leave", anssi: "below", asd: "leave" }, check: "CMP-SSH-HOSTKEY-EC" },
  { name: "P-384", use: "kxSig", cells: { nist: "until2028", nsa: "interim", anssi: "interim", asd: "interim" }, check: "pass" },
  { name: "RSA-2048", use: "certSig", cells: { nist: "until2028", nsa: "below", anssi: "below", asd: "none" }, check: "CMP-TLS-CERT-LEAF-RSA-UNDER-3072" },
  { name: "RSA-3072", use: "certSig", cells: { nist: "until2028", nsa: "interim", anssi: "interim", asd: "none" }, check: "pass" },
  { name: "DSA (ssh-dss)", use: "legacySig", cells: { nist: "disallowed", nsa: "leaveNow", anssi: "none", asd: "leaveNow" }, check: "CMP-SSH-HOSTKEY-DSA" },
  { name: "1024-bit DH, RFC 5114 groups", use: "legacyKx", cells: { nist: "disallowed", nsa: "leaveNow", anssi: "none", asd: "leaveNow" }, check: "CMP-SSH-KX-WEAK-DH" },
];

const DAY = 86_400_000;
/** Position of a date on the ruler, 0 to 100. */
export function rulerPos(date: string): number {
  const from = Date.parse(RULER_FROM), to = Date.parse(RULER_TO);
  return Math.min(100, Math.max(0, ((Date.parse(date) - from) / (to - from)) * 100));
}
export const RULER_YEARS = Array.from({ length: 10 }, (_, i) => 2027 + i);
/** Every milestone, soonest first, for the list under the ruler. */
export function upcoming(): (Milestone & { lane: string; url: string })[] {
  return LANES.flatMap((l) => l.milestones.map((m) => ({ ...m, lane: l.key, url: l.url }))).sort((a, b) => a.date.localeCompare(b.date));
}
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
