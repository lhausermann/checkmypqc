// Website visit statistics with Matomo (website build only; the private app never loads it).
// Privacy rules:
// - no cookies, and the browser's Do Not Track setting is respected;
// - only the page section is reported (e.g. "/learn"). The URL fragment is never sent: it can
//   hold a shared result, and asset routes carry local ids. Query strings are never sent either;
// - links whose URL could contain a checked service (mailto share) carry the `matomo_ignore` class.
import { publisher } from "@publisher";
import { parseHash } from "./router";

type Cmd = unknown[];
declare global {
  interface Window {
    _paq?: Cmd[];
  }
}

// Keep in sync with the routes in App.tsx; anything else is reported as "/other".
const SECTIONS = new Set([
  "/", "/watchlist", "/data", "/algorithms", "/about", "/privacy", "/contact", "/install",
  "/learn", "/learn/how-it-works", "/learn/why-pqc", "/learn/migration", "/learn/next-steps", "/learn/fix", "/learn/scope", "/learn/references", "/learn/ai", "/updates",
]);

/** Reduce a hash route to a coarse, identifier-free section name. */
export function sectionOf(hash: string): string {
  const { path } = parseHash(hash);
  if (path === "/r") return "/shared-result";
  if (path.startsWith("/asset/")) return "/asset";
  return SECTIONS.has(path) ? path : "/other";
}

function pageUrl(): string {
  const s = sectionOf(location.hash);
  return `${location.origin}${s === "/" ? "/" : s}`;
}

/** Count a click on a call to action (category `CTA`, action `advisory` or `updates`). Website only. */
export function trackCta(action: "advisory" | "updates") {
  if (__TARGET__ !== "site" || !publisher.analytics.matomoUrl || typeof window === "undefined") return;
  window._paq = window._paq || [];
  window._paq.push(["trackEvent", "CTA", action]);
}

export function initAnalytics() {
  const a = publisher.analytics;
  if (__TARGET__ !== "site" || !a.matomoUrl || typeof window === "undefined") return;
  window._paq = window._paq || [];
  // Matomo swaps window._paq for its own object once loaded, so always push through window._paq.
  const paq = { push: (cmd: Cmd) => window._paq!.push(cmd) };
  paq.push(["disableCookies"]);
  paq.push(["setDoNotTrack", true]);
  paq.push(["setCustomUrl", pageUrl()]);
  paq.push(["trackPageView"]);
  paq.push(["enableLinkTracking"]);
  paq.push(["setTrackerUrl", `${a.matomoUrl.replace(/\/?$/, "/")}matomo.php`]);
  paq.push(["setSiteId", a.matomoSiteId]);

  let last = pageUrl();
  addEventListener("hashchange", () => {
    const url = pageUrl();
    if (url === last) return;
    paq.push(["setReferrerUrl", last]);
    paq.push(["setCustomUrl", url]);
    paq.push(["setDocumentTitle", document.title]);
    paq.push(["trackPageView"]);
    last = url;
  });

  const g = document.createElement("script");
  g.async = true;
  g.src = a.matomoScript;
  g.referrerPolicy = "no-referrer";
  document.head.appendChild(g);
}
