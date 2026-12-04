import data from "../../engine/registry/registry.v2.json";

export type AlgType = "hybrid" | "pq" | "classical" | "signal";
export type Maturity = "current" | "draft" | "deprecated";
export type Contribution = "pqc" | "experimental" | "classical" | "ignore";

export interface TlsGroup {
  id: string;
  code: number;
  type: AlgType;
  maturity: Maturity;
  probe: "full" | "retry" | "none";
  verdict: Contribution;
  source: string;
}
export interface SshKex {
  id: string;
  type: AlgType;
  maturity: Maturity;
  verdict: Contribution;
  source: string;
}
export interface Registry {
  version: string;
  updated: string;
  tls: TlsGroup[];
  ssh: SshKex[];
}

export const registry = data as Registry;

export function codepointHex(code: number): string {
  return "0x" + code.toString(16).toUpperCase().padStart(4, "0");
}

export function findAlgorithm(id: string): { protocol: "tls" | "ssh"; entry: TlsGroup | SshKex } | undefined {
  const t = registry.tls.find((g) => g.id === id);
  if (t) return { protocol: "tls", entry: t };
  const s = registry.ssh.find((k) => k.id === id);
  if (s) return { protocol: "ssh", entry: s };
  return undefined;
}
