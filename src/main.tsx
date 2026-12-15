import "./lib/trusted-types";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { I18nProvider, resolveLocale, savedLocale } from "./i18n";
import { initAnalytics } from "./lib/analytics";
import { parsePath, pathFor, PATH_MODE } from "./lib/router";
import { AppProvider } from "./state/app";
import "./styles/globals.css";

/**
 * Website: the home page in English is at "/". A visitor who chose another language, or whose browser
 * prefers one, goes to that language's home page (e.g. /fr/). Only the bare home page redirects, so every
 * other URL shows the language it names, for people and crawlers alike. The fragment (a shared result) is
 * kept.
 */
function languageRedirect(): boolean {
  if (!PATH_MODE || location.pathname !== "/") return false;
  const l = resolveLocale(undefined, savedLocale());
  if (l === "en") return false;
  location.replace(pathFor("/", l) + location.hash);
  return true;
}

if (!languageRedirect()) {
  initAnalytics();
  const el = document.getElementById("root")!;
  const locale = PATH_MODE ? parsePath(location.pathname).locale : undefined;
  const tree = (
    <StrictMode>
      <I18nProvider initialLocale={locale}>
        <AppProvider>
          <App />
        </AppProvider>
      </I18nProvider>
    </StrictMode>
  );
  // A prerendered page is taken over in place; other routes (watchlist, shared results in the fragment,
  // pages served through the fallback) are rendered from scratch.
  const here = location.pathname.replace(/\/?$/, "/");
  const prerendered = PATH_MODE && el.dataset.path === here && !location.hash.startsWith("#/");
  if (prerendered) hydrateRoot(el, tree);
  else {
    el.replaceChildren();
    createRoot(el).render(tree);
  }
}
