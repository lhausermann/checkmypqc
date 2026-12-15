// Build-time rendering of the website's pages (scripts/prerender.ts): the same React components as in
// the browser, rendered to HTML so search engines and AI assistants read the full page without running
// JavaScript. The browser then takes over the page (hydration, src/main.tsx).
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import { I18nProvider, SUPPORTED, translator } from "./i18n";
import { parsePath } from "./lib/router";
import { AppProvider } from "./state/app";
import { sitePages } from "./features/seo/pages";

export { SUPPORTED as LOCALES };

/** The public pages of one language, with their titles, descriptions and structured data. */
export function pages(locale: string) {
  return sitePages(translator(locale), locale);
}

/** HTML of the page at a URL path ("/fr/fix/nginx/"). */
export function render(urlPath: string): string {
  const { locale, path } = parsePath(urlPath);
  return renderToString(
    <StrictMode>
      <I18nProvider initialLocale={locale}>
        <AppProvider>
          <App ssr={{ path, params: new URLSearchParams(), locale }} />
        </AppProvider>
      </I18nProvider>
    </StrictMode>,
  );
}
