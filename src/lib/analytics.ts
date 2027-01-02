// Website visit statistics with Matomo (website build only; the private app never loads it).
// Privacy rules:
// - no cookies, and the browser's Do Not Track setting is respected;
// - only the page is reported (e.g. "/fr/learn/why-pqc"), from a fixed list of public pages. The URL
//   fragment is never sent: it can hold a shared result or a service name, and asset routes carry local
//   ids. Query strings are never sent either;
// - links whose URL could contain a checked service (mailto share) carry the `matomo_ignore` class.
import { publisher } from "@publisher";
import { onRouteChange, parseHash, parsePath } from "./router";

type Cmd = unknown[];
declare global {
  interface Window {
    _paq?: Cmd[];
  }
}

// Keep in sync with the routes in App.tsx; anything else is reported as "/other".
const SECTIONS = new Set([
  "/", "/watchlist", "/data", "/algorithms", "/about", "/privacy", "/contact", "/install", "/updates",
  "/learn", "/learn/how-it-works", "/learn/why-pqc", "/learn/timeline", "/news", "/learn/next-steps", "/learn/scope", "/learn/references", "/learn/ai",
  "/fix", "/findings", "/glossary", "/faq", "/index",
]);
/** Public pages with a public id: fix guides, findings, glossary terms, index months. */
const PUBLIC_DETAIL = /^\/(fix|findings|glossary|index)\/[\w.-]+$/;

/**
 * Reduce a location to a coarse, identifier-free page name: the language prefix, then a known page.
 * Shared results, local asset ids and anything unknown never appear.
 */
export function sectionOf(loc: { pathname: string; hash: string }): string {
  const { locale, path: fromPath } = parsePath(loc.pathname);
  // App routes in the fragment (the private app, shared results, old `#/…` links).
  const path = loc.hash.startsWith("#/") ? parseHash(loc.hash).path : fromPath;
  const lang = locale === "en" ? "" : `/${locale}`;
  if (path === "/r") return `${lang}/shared-result`;
  if (path.startsWith("/asset/")) return `${lang}/asset`;
  const known = SECTIONS.has(path) || PUBLIC_DETAIL.test(path) ? path : "/other";
  return known === "/" ? `${lang}/` : `${lang}${known}`;
}

function pageUrl(): string {
  return `${location.origin}${sectionOf(location)}`;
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
  onRouteChange(() => {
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
