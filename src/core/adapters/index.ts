import { createLiveAdapter, directSocketsAvailable } from "./live";
import { remoteAdapter } from "./remote";
import type { Capability } from "./types";

let cached: Promise<Capability> | null = null;

/**
 * Website: one-click checks through the checkmypqc.com checker.
 * Private app: checks from this device only; it never falls back to the server.
 */
export function detectCapability(): Promise<Capability> {
  cached ??= (async (): Promise<Capability> => {
    if (__TARGET__ === "site") return { status: "remote", adapter: remoteAdapter };
    if (!directSocketsAvailable()) return { status: "unavailable", reason: "no-direct-sockets" };
    const adapter = await createLiveAdapter();
    return adapter ? { status: "live", adapter } : { status: "unavailable", reason: "no-engine" };
  })();
  return cached;
}

export type BrowserSupport = "chromium-desktop" | "chromeos" | "other";

/** Coarse browser family for the private-app page; no fingerprinting beyond what is shown. */
export function browserSupport(): BrowserSupport {
  const ua = navigator.userAgent;
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[]; mobile: boolean } }).userAgentData;
  const chromium = brands ? brands.brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand)) : /Chrome\//.test(ua);
  if (!chromium || brands?.mobile || /Android|iPhone|iPad/.test(ua)) return "other";
  return /CrOS/.test(ua) ? "chromeos" : "chromium-desktop";
}
