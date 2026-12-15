import { useEffect, useState } from "react";

// Two routing modes from one codebase:
// - the website uses real paths ("/learn/why-pqc/", "/fr/fix/nginx/"), so every page is a crawlable,
//   prerendered HTML file (scripts/prerender.ts). English is at the root, other languages under /<lang>/.
// - the private app (Isolated Web App) keeps `#/` routes: it is offline and never crawled.
//
// Privacy (PRD §9): what could name a checked service stays in the URL *fragment*, which browsers never
// send to a server. So on the website too, shared results (`/#/r?d=…`) and pre-filled checks
// (`/#/?target=…`) remain fragment routes. Every other old `#/…` link is rewritten to its path.

export const PATH_MODE = typeof __TARGET__ !== "undefined" && __TARGET__ === "site";

/** Languages with a URL prefix; English has none. Keep in sync with i18n SUPPORTED. */
const PREFIXED = ["fr", "de", "es", "it", "nl"];

/** Routes whose data lives in the fragment, never in the path or query. */
const FRAGMENT_ROUTES = new Set(["/", "/r"]);

/** Old app routes that now have a different canonical path. */
const ALIASES: Record<string, string> = { "/learn/fix": "/fix" };

export interface Route {
  path: string;
  params: URLSearchParams;
  /** Language from the URL prefix (website only). */
  locale?: string;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: ALIASES[path || "/"] ?? (path || "/"), params: new URLSearchParams(query) };
}

/** "/fr/fix/nginx/" → { locale: "fr", path: "/fix/nginx" }. */
export function parsePath(pathname: string): { locale: string; path: string } {
  const parts = pathname.split("/").filter(Boolean);
  const locale = parts[0] && PREFIXED.includes(parts[0]) ? parts.shift()! : "en";
  const path = "/" + parts.join("/");
  return { locale, path: ALIASES[path] ?? path };
}

/** The route for a location. On the website, a fragment route (`#/r?d=…`) wins over the path. */
export function routeOf(loc: { pathname: string; hash: string }): Route {
  if (!PATH_MODE) return parseHash(loc.hash);
  const { locale, path } = parsePath(loc.pathname);
  if (loc.hash.startsWith("#/")) {
    const h = parseHash(loc.hash);
    if (FRAGMENT_ROUTES.has(h.path)) return { ...h, locale };
  }
  return { path, params: new URLSearchParams(), locale };
}

let prefix = "";
/** Set by the i18n provider: links keep the current language. */
export function setLinkLocale(locale: string) {
  prefix = PREFIXED.includes(locale) ? `/${locale}` : "";
}

/** The URL of a page in a given language (website), with a trailing slash. */
export function pathFor(path: string, locale?: string): string {
  const p = locale === undefined ? prefix : PREFIXED.includes(locale) ? `/${locale}` : "";
  if (path === "/") return p ? `${p}/` : "/";
  const [base, rest] = splitSuffix(path);
  return `${p}${base.replace(/\/?$/, "/")}${rest}`;
}

function splitSuffix(path: string): [string, string] {
  const i = path.search(/[?#]/);
  return i < 0 ? [path, ""] : [path.slice(0, i), path.slice(i)];
}

/** Link target for an app route. Fragment routes with data (`/?target=`, `/r?d=`) stay fragments. */
export function href(path: string): string {
  if (!PATH_MODE) return `#${path}`;
  const [base, rest] = splitSuffix(path);
  if (rest.startsWith("?") && FRAGMENT_ROUTES.has(base || "/")) return `${pathFor("/")}#${path}`;
  return pathFor(path);
}

const listeners = new Set<() => void>();
function notify() {
  for (const l of listeners) l();
}

export function navigate(path: string) {
  if (!PATH_MODE) {
    location.hash = path;
    return;
  }
  const url = href(path);
  if (url === location.pathname + location.hash) return;
  history.pushState(null, "", url);
  notify();
}

/** Website: go to a full URL path (already language-prefixed). */
export function navigateTo(url: string) {
  history.pushState(null, "", url);
  notify();
}

/** Website: old `#/learn/…` links become real paths (fragment routes with data are left alone). */
function upgradeLegacyHash() {
  if (!PATH_MODE || !location.hash.startsWith("#/")) return;
  const h = parseHash(location.hash);
  if (FRAGMENT_ROUTES.has(h.path) && [...h.params.keys()].length) return;
  history.replaceState(null, "", pathFor(h.path, parsePath(location.pathname).locale));
}

/** Website: same-origin links to pages change the route without a reload. */
function interceptClicks(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.("a");
  if (!a || a.target || a.hasAttribute("download") || a.getAttribute("rel")?.includes("external")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  // Files (llms.txt, data downloads, sitemap) and the API are not pages.
  if (/\.[a-z0-9]+$/i.test(url.pathname) || url.pathname.startsWith("/api/")) return;
  // In-page anchors ("#main", "#q1").
  if (url.pathname === location.pathname && url.hash && !url.hash.startsWith("#/")) return;
  e.preventDefault();
  history.pushState(null, "", url.pathname + url.hash);
  notify();
}

/** `initial` is the route being prerendered (no `location` at build time). */
export function useRoute(initial?: Route): Route {
  const [route, setRoute] = useState<Route>(() => initial ?? routeOf(location));
  useEffect(() => {
    upgradeLegacyHash();
    const on = () => {
      upgradeLegacyHash();
      setRoute(routeOf(location));
      if (!location.hash || location.hash.startsWith("#/")) window.scrollTo({ top: 0 });
      document.getElementById("main")?.focus({ preventScroll: true });
    };
    listeners.add(on);
    addEventListener("hashchange", on);
    addEventListener("popstate", on);
    if (PATH_MODE) document.addEventListener("click", interceptClicks);
    // Old `#/…` links on first load, without scrolling or moving focus.
    upgradeLegacyHash();
    setRoute(routeOf(location));
    return () => {
      listeners.delete(on);
      removeEventListener("hashchange", on);
      removeEventListener("popstate", on);
      if (PATH_MODE) document.removeEventListener("click", interceptClicks);
    };
  }, []);
  return route;
}

/** Subscribe to route changes outside React (analytics). */
export function onRouteChange(fn: () => void): () => void {
  listeners.add(fn);
  addEventListener("hashchange", fn);
  addEventListener("popstate", fn);
  return () => {
    listeners.delete(fn);
    removeEventListener("hashchange", fn);
    removeEventListener("popstate", fn);
  };
}
