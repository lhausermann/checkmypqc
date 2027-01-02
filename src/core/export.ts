// User-initiated export/import (PRD §5). Import is parsed as data only, never executed.
import { assetKey } from "./asset";
import type { Asset, Observation, Verdict } from "./types";

export const EXPORT_SCHEMA = "pqc-check/export";
export const EXPORT_VERSION = 1;

export interface ExportFile {
  schema: typeof EXPORT_SCHEMA;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  assets: Asset[];
  observations: Observation[];
}

export function buildExport(assets: Asset[], observations: Observation[]): ExportFile {
  return { schema: EXPORT_SCHEMA, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), assets, observations };
}

export type ImportError = "not_json" | "wrong_schema" | "unsupported_version" | "invalid" | "too_large";

const VERDICTS: Verdict[] = ["pqc_used", "pqc_supported", "classical", "experimental", "unknown"];
const isStr = (v: unknown): v is string => typeof v === "string" && v.length < 4096;

function validAsset(a: unknown): a is Asset {
  if (!a || typeof a !== "object") return false;
  const x = a as Record<string, unknown>;
  return (
    isStr(x.id) &&
    (x.protocol === "tls" || x.protocol === "ssh") &&
    isStr(x.host) &&
    /^[a-z0-9.:-]+$/.test(x.host) &&
    Number.isInteger(x.port) &&
    (x.port as number) >= 1 &&
    (x.port as number) <= 65535 &&
    (x.sni === undefined || isStr(x.sni)) &&
    (x.label === undefined || isStr(x.label)) &&
    isStr(x.createdAt)
  );
}

const isArr = (v: unknown, max = 200) => Array.isArray(v) && v.length <= max;
const strArr = (v: unknown) => isArr(v) && (v as unknown[]).every(isStr);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function validTlsOutcome(p: unknown): boolean {
  if (!isObj(p) || !isStr(p.group) || !isStr(p.result)) return false;
  const chain = p.certificate_chain;
  return chain === undefined || (isArr(chain, 10) && (chain as unknown[]).every((c) => isObj(c) && isStr(c.key) && isStr(c.signature)));
}

function validClientOutcomes(v: unknown): boolean {
  return v === undefined || (isArr(v, 10) && (v as unknown[]).every((c) => isObj(c) && isStr(c.client) && (c.kex === undefined || isStr(c.kex))));
}

const SEVERITIES = ["high", "medium", "low", "info"];
const FINDING_ID = /^CMP-[A-Z0-9-]{3,36}$/;

function validFindings(v: unknown): boolean {
  return v === undefined || (isArr(v, 20) && (v as unknown[]).every((f) => isObj(f) && typeof f.id === "string" && FINDING_ID.test(f.id) && SEVERITIES.includes(f.severity as string)));
}

/** Structural check of an observation from an untrusted source (import file or share link). */
export function validObservationShape(o: unknown): o is Observation {
  if (!o || typeof o !== "object") return false;
  const x = o as Record<string, unknown>;
  const c = x.classification as Record<string, unknown> | undefined;
  const tls = x.tls as unknown[] | undefined;
  const ssh = x.ssh as Record<string, unknown> | undefined;
  return (
    isStr(x.id) &&
    isStr(x.assetId) &&
    isStr(x.observedAt) &&
    !Number.isNaN(Date.parse(x.observedAt)) &&
    !!c &&
    VERDICTS.includes(c.verdict as Verdict) &&
    isStr(c.reason) &&
    ["pq_algorithms", "draft_algorithms", "classical_algorithms", "unrecognised_algorithms"].every((k) => strArr(c[k])) &&
    (c.browser_group === undefined || isStr(c.browser_group)) &&
    (c.cnsa2_accepted === undefined || typeof c.cnsa2_accepted === "boolean") &&
    (c.cnsa2_group === undefined || isStr(c.cnsa2_group)) &&
    (c.ssh_pq_host_keys === undefined || strArr(c.ssh_pq_host_keys)) &&
    validFindings(c.findings) &&
    (tls === undefined || (isArr(tls, 20) && tls.every(validTlsOutcome))) &&
    (ssh === undefined || (!!ssh && typeof ssh === "object" && strArr(ssh.kex_algorithms) && strArr(ssh.host_key_algorithms) && validClientOutcomes(ssh.client_outcomes)))
  );
}

function validObservation(o: unknown, ids: Set<string>): o is Observation {
  return validObservationShape(o) && ids.has((o as Observation).assetId);
}

export function parseImport(text: string): { ok: true; data: ExportFile } | { ok: false; error: ImportError } {
  if (text.length > 20 * 1024 * 1024) return { ok: false, error: "too_large" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "not_json" };
  }
  const r = raw as Partial<ExportFile>;
  if (!r || r.schema !== EXPORT_SCHEMA) return { ok: false, error: "wrong_schema" };
  if (r.version !== EXPORT_VERSION) return { ok: false, error: "unsupported_version" };
  if (!Array.isArray(r.assets) || !Array.isArray(r.observations)) return { ok: false, error: "invalid" };
  if (!r.assets.every(validAsset)) return { ok: false, error: "invalid" };
  const assets = r.assets.map((a) => ({ ...a, key: assetKey(a) }));
  const ids = new Set(assets.map((a) => a.id));
  if (!r.observations.every((o) => validObservation(o, ids))) return { ok: false, error: "invalid" };
  return { ok: true, data: { ...(r as ExportFile), assets } };
}

const csvCell = (v: string) => (/[",\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : v);

/** One row per asset with its latest result. Cells are escaped against CSV formula injection. */
export function buildCsv(assets: Asset[], latest: Map<string, Observation | undefined>): string {
  const rows = [["protocol", "host", "port", "label", "verdict", "evidence_level", "pq_algorithms", "observed_at_utc"]];
  for (const a of assets) {
    const o = latest.get(a.id);
    rows.push([
      a.protocol,
      a.host,
      String(a.port),
      a.label ?? "",
      o?.classification.verdict ?? "",
      o?.classification.evidence_level ?? "",
      o?.classification.pq_algorithms.join(" ") ?? "",
      o?.observedAt ?? "",
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function downloadFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
