// Monthly PQC index: turns one probe result per domain into a compact record, and records into the
// month's summary. Plain JavaScript (no build step) so the workflow runner and vitest both import it.
// Method: docs/index-methodology.md.

/** The month Chrome intends to stop trusting P-256 CA keys (blog.google, 3 December 2026). */
export const P256_CUTOFF = "2027-03-15";

/** @typedef {{rank:number, domain:string, verdict:string, reason:string, browser:string|null, tls12:boolean|null, findings:string[], leaf:string|null, cas:string[], cnsa2?:boolean|null}} SiteRecord */

/**
 * One domain's compact record from `probe --json tls <domain> 443` output.
 * @param {any} out parsed probe output (or null when the probe itself failed)
 * @returns {SiteRecord}
 */
export function compact(out, rank, domain) {
  const c = out?.classification;
  if (!c) return { rank, domain, verdict: "unknown", reason: "probe_failed", browser: null, tls12: null, findings: [], leaf: null, cas: [], cnsa2: null };
  // The certificates a browser would see: the browser-like probe, else any probe that got them.
  const probes = Array.isArray(out.probes) ? out.probes : [];
  const has = (p) => Array.isArray(p.certificate_chain) && p.certificate_chain.length > 0;
  const chain = (probes.find((p) => p.group === "modern" && has(p)) ?? probes.find(has))?.certificate_chain ?? [];
  return {
    rank,
    domain,
    verdict: c.verdict,
    reason: c.reason ?? "",
    browser: c.browser_group ?? null,
    tls12: typeof c.tls12_accepted === "boolean" ? c.tls12_accepted : null,
    findings: (c.findings ?? []).map((f) => f.id),
    leaf: chain[0]?.key ?? null,
    cas: chain.slice(1).map((x) => x.key),
    // CNSA 2.0 key exchange (ML-KEM-1024) accepted; null when the engine (before 0.6) or the probes did not say.
    cnsa2: typeof c.cnsa2_accepted === "boolean" ? c.cnsa2_accepted : null,
  };
}

const bump = (o, k, n = 1) => {
  o[k] = (o[k] ?? 0) + n;
};

/**
 * Counts for one month. Shares are computed where they are shown, from these counts.
 * "Reachable" means the scan got an answer (any verdict but `unknown`); a domain that is not a website
 * (a CDN or API name, or an apex without HTTPS) is counted as unreachable, never as classical.
 * @param {SiteRecord[]} records
 */
export function summarise(records) {
  const s = {
    scanned: records.length,
    reachable: 0,
    unreachable: { total: 0, byReason: {} },
    verdicts: { pqc_used: 0, pqc_supported: 0, classical: 0, experimental: 0 },
    browserPq: 0,
    browserGroups: {},
    tls12: { accepted: 0, tested: 0 },
    cnsa2: { accepted: 0, tested: 0 },
    findings: {},
    p256: { caCertain: 0, caLikely: 0, leaf: 0 },
    leafKeys: {},
    caKeys: {},
  };
  for (const r of records) {
    if (r.verdict === "unknown") {
      s.unreachable.total++;
      bump(s.unreachable.byReason, r.reason || "unknown");
      continue;
    }
    s.reachable++;
    bump(s.verdicts, r.verdict);
    if (r.browser && /MLKEM/i.test(r.browser)) {
      s.browserPq++;
      bump(s.browserGroups, r.browser);
    }
    if (typeof r.cnsa2 === "boolean") {
      s.cnsa2.tested++;
      if (r.cnsa2) s.cnsa2.accepted++;
    }
    if (r.tls12 !== null) {
      s.tls12.tested++;
      if (r.tls12) s.tls12.accepted++;
    }
    for (const id of r.findings) bump(s.findings, id);
    if (r.findings.includes("CMP-TLS-CERT-CA-P256")) s.p256.caCertain++;
    if (r.findings.includes("CMP-TLS-CERT-CA-P256-LIKELY")) s.p256.caLikely++;
    if (r.findings.includes("CMP-TLS-CERT-LEAF-P256")) s.p256.leaf++;
    if (r.leaf) bump(s.leafKeys, r.leaf);
    for (const k of new Set(r.cas)) bump(s.caKeys, k);
  }
  return s;
}

/** Days from `from` (YYYY-MM-DD, UTC) until the Chrome cutoff; negative once it has passed. */
export function daysToCutoff(from) {
  return Math.round((Date.parse(P256_CUTOFF + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

/**
 * The file committed for a month: summary over every scanned domain, plus the records of the top
 * `publishTop` only. The full per-domain results stay in the workflow artifact, not in git.
 */
export function buildMonth({ month, generated, engine, registry, tranco, records, publishTop = 100 }) {
  const sorted = [...records].sort((a, b) => a.rank - b.rank);
  return {
    schema: 1,
    month,
    generated,
    engine,
    registry,
    tranco,
    scanned: sorted.length,
    summary: summarise(sorted),
    sites: sorted.filter((r) => r.rank <= publishTop),
    publishedTop: publishTop,
  };
}
