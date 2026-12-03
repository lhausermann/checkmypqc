// Private share links: the result is compressed into the URL *fragment* (after "#"), which
// browsers never send to any server. Nothing is stored anywhere; the recipient's browser
// rebuilds the result from the link. Raw evidence bytes are left out to keep links short.
import { publisher } from "@publisher";
import { validObservationShape } from "./export";
import type { AssetInput, Observation, Protocol } from "./types";
import { assetKey } from "./asset";

const VERSION = 1;
const MAX_ENCODED = 16 * 1024;

interface Payload {
  v: number;
  a: { p: Protocol; h: string; n: number };
  o: Omit<Observation, "id" | "assetId" | "excerpt">;
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) throw new Error("too large");
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Base URL for share links: the public website, even when sharing from the private app. */
export function shareBase(): string {
  if (__TARGET__ === "site" && typeof location !== "undefined" && location.protocol.startsWith("http")) return `${location.origin}/`;
  return `${(publisher.siteUrl || "https://checkmypqc.com").replace(/\/$/, "")}/`;
}

export async function encodeShare(asset: Pick<AssetInput, "protocol" | "host" | "port">, obs: Observation): Promise<string> {
  const { id: _id, assetId: _a, excerpt: _e, ...o } = obs;
  const payload: Payload = { v: VERSION, a: { p: asset.protocol, h: asset.host, n: asset.port }, o };
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream("deflate-raw"));
  return `${shareBase()}#/r?d=${toBase64Url(packed)}`;
}

export type SharedResult = { asset: AssetInput; obs: Observation };

/** Decode a share fragment. Everything is validated as data; nothing is executed. */
export async function decodeShare(d: string): Promise<SharedResult | null> {
  try {
    if (!d || d.length > MAX_ENCODED || !/^[A-Za-z0-9_-]+$/.test(d)) return null;
    const raw = await pipe(fromBase64Url(d), new DecompressionStream("deflate-raw"), 256 * 1024);
    const p = JSON.parse(new TextDecoder().decode(raw)) as Payload;
    if (p?.v !== VERSION || !p.a || (p.a.p !== "tls" && p.a.p !== "ssh")) return null;
    if (typeof p.a.h !== "string" || !/^[a-z0-9.:-]{1,253}$/.test(p.a.h)) return null;
    if (!Number.isInteger(p.a.n) || p.a.n < 1 || p.a.n > 65535) return null;
    const obs = { ...p.o, id: "shared", assetId: "shared" } as Observation;
    if (!validObservationShape(obs)) return null;
    const sni = p.a.p === "tls" && !p.a.h.includes(":") && !/^[\d.]+$/.test(p.a.h) ? p.a.h : undefined;
    const asset: AssetInput = { protocol: p.a.p, host: p.a.h, port: p.a.n, sni, key: "" };
    asset.key = assetKey(asset);
    return { asset, obs };
  } catch {
    return null;
  }
}
