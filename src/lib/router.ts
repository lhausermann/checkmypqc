import { useEffect, useState } from "react";

// Hash routes keep the app a single static file set. Asset ids in routes are opaque local ids,
// so hostnames never appear in URLs (PRD §9).
export function parseHash(hash = location.hash): { path: string; params: URLSearchParams } {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}

export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0 });
      document.getElementById("main")?.focus({ preventScroll: true });
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function navigate(path: string) {
  location.hash = path;
}

export const href = (path: string) => `#${path}`;
