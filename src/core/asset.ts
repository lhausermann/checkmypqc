import type { AssetInput, Protocol } from "./types";

/** Error codes map to translated messages in the UI (`input.error.<code>`). */
export type AssetError =
  | "empty"
  | "credentials"
  | "scheme"
  | "port"
  | "host"
  | "too_long";

export type ParseResult = { ok: true; asset: AssetInput; stripped: boolean } | { ok: false; error: AssetError };

const DEFAULT_PORT: Record<Protocol, number> = { tls: 443, ssh: 22 };

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

function validHostname(host: string): boolean {
  if (host.length > 253) return false;
  const labels = host.replace(/\.$/, "").split(".");
  return labels.length >= 1 && labels.every((l) => LABEL.test(l));
}

export function isIpLiteral(host: string): boolean {
  return IPV4.test(host) || host.includes(":");
}

export function assetKey(a: Pick<AssetInput, "protocol" | "host" | "port" | "sni">): string {
  return [a.protocol, a.host, a.port, a.sni ?? ""].join("|");
}

/**
 * Turn whatever the user typed, pasted or dropped into a probe target.
 * Paths, queries and fragments are discarded here, before anything is stored or sent.
 */
export function parseAssetInput(raw: string, override?: { protocol?: Protocol; port?: number }): ParseResult {
  let input = raw.trim();
  if (!input) return { ok: false, error: "empty" };
  if (input.length > 2048) return { ok: false, error: "too_long" };

  let protocol: Protocol | undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(input);
  if (scheme) {
    const s = scheme[1].toLowerCase();
    if (s === "https") protocol = "tls";
    else if (s === "ssh") protocol = "ssh";
    else return { ok: false, error: "scheme" };
    // Parse every scheme as https so the WHATWG URL parser applies IDNA and IPv6 rules.
    input = "https://" + input.slice(scheme[0].length);
  } else {
    input = "https://" + input;
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, error: "host" };
  }
  if (url.username || url.password) return { ok: false, error: "credentials" };

  const stripped = (url.pathname !== "/" && url.pathname !== "") || url.search !== "" || url.hash !== "";

  let host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isV6 = host.startsWith("[");
  if (isV6) host = host.slice(1, -1);
  if (!host) return { ok: false, error: "host" };
  if (!isV6 && !IPV4.test(host) && !validHostname(host)) return { ok: false, error: "host" };
  // A string of digits and dots that is not a valid IPv4 address is not a hostname either.
  if (!isV6 && /^[\d.]+$/.test(host) && !IPV4.test(host)) return { ok: false, error: "host" };

  let port: number | undefined = url.port ? Number(url.port) : undefined;
  // URL drops :443 for https; recover an explicit port from the raw text.
  if (port === undefined) {
    const m = /^[^/?#]*?:(\d+)(?:[/?#]|$)/.exec(input.slice("https://".length).replace(/^\[[^\]]*\]/, "h"));
    if (m) port = Number(m[1]);
  }
  if (override?.port !== undefined) port = override.port;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return { ok: false, error: "port" };

  if (override?.protocol) protocol = override.protocol;
  if (!protocol) protocol = port === 22 ? "ssh" : "tls";
  port ??= DEFAULT_PORT[protocol];

  const sni = protocol === "tls" && !isIpLiteral(host) ? host : undefined;
  const asset: AssetInput = { protocol, host, port, sni, key: "" };
  asset.key = assetKey(asset);
  return { ok: true, asset, stripped };
}

/** Human-readable target, e.g. `example.com:443` or `[2001:db8::1]:22`. */
export function formatTarget(a: Pick<AssetInput, "host" | "port">): string {
  const h = a.host.includes(":") ? `[${a.host}]` : a.host;
  return `${h}:${a.port}`;
}

/** Hostnames are stored as ASCII (punycode); show Unicode where the browser can decode it. */
export function displayHost(host: string): string {
  if (!host.includes("xn--")) return host;
  try {
    return toUnicode(host);
  } catch {
    return host;
  }
}

// Minimal punycode decoder (RFC 3492) for display only.
function toUnicode(host: string): string {
  return host
    .split(".")
    .map((label) => (label.startsWith("xn--") ? decodeLabel(label.slice(4)) ?? label : label))
    .join(".");
}

function decodeLabel(input: string): string | null {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  let n = 128, i = 0, bias = 72;
  const out: number[] = [];
  let b = input.lastIndexOf("-");
  if (b < 0) b = 0;
  for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
  const adapt = (delta: number, num: number, first: boolean) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / num);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) {
      delta = Math.floor(delta / (base - tMin));
      k += base;
    }
    return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length; ) {
    const oldi = i;
    for (let w = 1, k = base; ; k += base) {
      if (idx >= input.length) return null;
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (digit >= base) return null;
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}
