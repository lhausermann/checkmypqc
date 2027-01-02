import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import webbundle from "rollup-plugin-webbundle";
import * as wbnSign from "wbn-sign";
import { publisher } from "./publisher.config";
import { buildLlms, type Registry } from "./scripts/llms";
import { buildNewsFeed } from "./scripts/news-feed";
import { buildCatalog } from "./scripts/catalog";
import { indexFiles, indexMarkdown } from "./scripts/index-pages";
import { prerender, type SsrModule } from "./scripts/prerender";
import { pathToFileURL } from "node:url";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Isolated Web App policy: no third-party code, WASM allowed, Trusted Types enforced.
const IWA_CSP =
  "base-uri 'none'; default-src 'self'; object-src 'none'; frame-src 'none'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; require-trusted-types-for 'script';";
const IWA_HEADERS = {
  "cross-origin-embedder-policy": "require-corp",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "content-security-policy": IWA_CSP,
};

/**
 * Website CSP, the single source of truth: injected as <meta> and written to dist/site/csp.txt,
 * which the check server sends as the header. HubSpot domains are added only in "embed" mode,
 * Matomo domains only when analytics is configured.
 */
export function siteCsp(): string {
  const embed = publisher.contact.mode === "embed";
  const hs = (list: string) => (embed ? " " + list : "");
  const HS = "https://*.hsforms.net https://*.hsforms.com https://*.hubspot.com https://*.hubspot.net https://*.hsappstatic.net";
  const a = publisher.analytics;
  const mtmScript = a.matomoUrl ? " " + new URL(a.matomoScript).origin : "";
  const mtmHit = a.matomoUrl ? " " + new URL(a.matomoUrl).origin : "";
  return [
    "default-src 'self'",
    `script-src 'self'${mtmScript}${hs(HS)}`,
    `style-src 'self' 'unsafe-inline'${hs("https://*.hsforms.net https://*.hsappstatic.net")}`,
    `img-src 'self' data:${mtmHit}${hs(HS)}`,
    `font-src 'self'${hs("https://*.hsappstatic.net https://*.hsforms.net")}`,
    `connect-src 'self'${mtmHit}${hs(HS + " https://*.hscollectedforms.net")}`,
    `frame-src ${embed ? HS : "'none'"}`,
    `form-action 'self'${hs(HS)}`,
    "base-uri 'none'",
    "object-src 'none'",
  ].join("; ");
}

function csp(target: "app" | "site", dev: boolean): Plugin {
  return {
    name: "pqc-csp",
    transformIndexHtml(html) {
      // The app gets its CSP from the signed bundle's headers; the dev server needs inline scripts for HMR.
      const tag =
        target === "site" && !dev
          ? `<meta http-equiv="Content-Security-Policy" content="${siteCsp()}" />\n    <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for language models (llms.txt)" />\n    <link rel="alternate" type="application/atom+xml" href="/news/feed.xml" title="checkmypqc.com: what\'s new" />\n    <!--seo-->`
          : "";
      return html.replace("<!--csp-->", tag);
    },
    generateBundle() {
      if (target === "site" && !dev) this.emitFile({ type: "asset", fileName: "csp.txt", source: siteCsp() + "; frame-ancestors 'none'\n" });
    },
  };
}

/** Monthly PQC index data (scripts/index/run.mjs); none yet means no index pages. */
function indexData() {
  const dir = new URL("./data/index/", import.meta.url);
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
        .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")))
    : [];
}

/**
 * Website only: after the client build, render every public page in every language from the React app
 * (src/entry-server.tsx, built for Node into dist/ssr) and write it as HTML with its own <head>, plus
 * sitemap.xml and robots.txt (scripts/prerender.ts).
 */
function prerenderPages(): Plugin {
  let outDir = "";
  return {
    name: "pqc-prerender",
    apply: "build",
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    async closeBundle() {
      const { build } = await import("vite");
      const ssrDir = resolve(outDir, "../ssr");
      process.env.PQC_SSR_BUILD = "1";
      try {
        await build({ mode: "site", logLevel: "warn", publicDir: false, build: { ssr: "src/entry-server.tsx", outDir: ssrDir, emptyOutDir: true } });
      } finally {
        delete process.env.PQC_SSR_BUILD;
      }
      const ssr = (await import(pathToFileURL(join(ssrDir, "entry-server.js")).href + `?t=${Date.now()}`)) as SsrModule;
      const today = new Date().toISOString().slice(0, 10);
      const { pages } = prerender({ ssr, outDir, site: publisher, today });
      console.log(`Prerendered ${pages} pages`);
    },
  };
}

/** Website only: emits /llms.txt, /llms-full.txt and /llms/<slug>.md (see scripts/llms.ts). */
function llms(): Plugin {
  return {
    name: "pqc-llms",
    generateBundle() {
      const en = JSON.parse(readFileSync(new URL("./src/i18n/locales/en.json", import.meta.url), "utf8"));
      const registry = JSON.parse(readFileSync(new URL("./engine/registry/registry.v2.json", import.meta.url), "utf8")) as Registry;
      const out = buildLlms({ en, registry, site: publisher, version: pkg.version });
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      emit("llms.txt", out.index);
      emit("llms-full.txt", out.full);
      for (const p of out.pages) emit(`llms/${p.slug}.md`, p.body);
      emit("news/feed.xml", buildNewsFeed({ en, base: publisher.siteUrl.replace(/\/$/, "") }));
      // Read by the check server's MCP endpoint (server/src/mcp.rs).
      emit("mcp/catalog.json", JSON.stringify(buildCatalog({ en, site: publisher, version: pkg.version }), null, 1) + "\n");
      // Monthly PQC index: data downloads and the markdown summary (the pages are prerendered React pages).
      const months = indexData();
      for (const f of indexFiles(months)) emit(f.path, f.content);
      if (months.length) {
        const t = (key: string, vars: Record<string, string> = {}) => {
          let s = String(key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), en) ?? key);
          for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
          return s;
        };
        emit("llms/pqc-index.md", indexMarkdown({ en: t, months, base: publisher.siteUrl.replace(/\/$/, "") }));
      }
    },
  };
}

/**
 * Signed Isolated Web App bundle (only when IWA_KEY is set).
 *
 * The bundle is packed in `writeBundle`, after Vite has written the final files. Packing earlier, in
 * `generateBundle` as rollup-plugin-webbundle does on its own, captures chunks whose
 * `__VITE_PRELOAD__` placeholders Vite 8 has not replaced yet, and the installed app then fails with
 * "ReferenceError: __VITE_PRELOAD__… is not defined". Packing from disk guarantees the bundle holds
 * exactly the files a normal build serves (public files included, since Vite copies them to outDir).
 */
function signedBundle(): Plugin[] {
  const keyFile = process.env.IWA_KEY;
  if (!keyFile) return [];
  const key = wbnSign.parsePemKey(readFileSync(keyFile, "utf8"));
  const output = "pqc-check.swbn";
  let outDir = "";
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  return [
    {
      name: "pqc-signed-bundle",
      apply: "build",
      configResolved(c) {
        outDir = resolve(c.root, c.build.outDir);
      },
      async writeBundle() {
        const files = walk(outDir).filter((f) => !f.endsWith(".swbn"));
        const bundle: Record<string, { type: "asset"; fileName: string; source: Uint8Array }> = {};
        for (const f of files) {
          const fileName = relative(outDir, f).split(sep).join("/");
          bundle[fileName] = { type: "asset", fileName, source: readFileSync(f) };
        }
        const packer = webbundle({
          baseURL: new wbnSign.WebBundleId(key).serializeWithIsolatedWebAppOrigin(),
          output,
          integrityBlockSign: { strategy: new wbnSign.NodeCryptoSigningStrategy(key) },
          headerOverride: IWA_HEADERS,
        }) as unknown as { generateBundle(this: unknown, o: unknown, b: unknown): Promise<void> };
        let signed: Uint8Array | undefined;
        await packer.generateBundle.call({ emitFile: (f: { source: Uint8Array }) => (signed = f.source) }, {}, bundle);
        if (!signed) throw new Error("web bundle was not produced");
        writeFileSync(join(outDir, output), signed);
        console.log(`Signed bundle: ${join(outDir, output)} (${files.length} files)`);
      },
    },
  ];
}

// Two builds from one codebase: `--mode app` (Isolated Web App) and `--mode site` (public website).
export default defineConfig(({ mode, command }) => {
  const target = mode === "site" ? "site" : "app";
  // The website never ships the probe engine; the app uses it once `make engine` has built it.
  const enginePkg = new URL("./src/engine-pkg/pqc_engine.js", import.meta.url);
  const engine = target === "app" && existsSync(enginePkg) ? "./src/core/engine-entry.ts" : "./src/core/engine-stub.ts";
  return {
    plugins: [react(), tailwindcss(), csp(target, command === "serve"), ...(target === "site" && command === "build" && !process.env.PQC_SSR_BUILD ? [llms(), prerenderPages()] : []), ...(target === "app" && command === "build" ? signedBundle() : [])],
    resolve: {
      alias: {
        "@engine": fileURLToPath(new URL(engine, import.meta.url)),
        "@publisher": fileURLToPath(new URL("./publisher.config.ts", import.meta.url)),
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    define: {
      __TARGET__: JSON.stringify(target),
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    publicDir: target === "app" ? "iwa/public" : "public",
    build: { outDir: `dist/${target}`, emptyOutDir: true, sourcemap: false, target: "es2022" },
    server: {
      port: target === "app" ? 5173 : 5174,
      proxy: target === "site" ? { "/api": "http://127.0.0.1:8787" } : undefined,
    },
    // `make dev-iwa` serves the production app build with the headers an IWA requires.
    preview: {
      port: target === "app" ? 5193 : 5194,
      proxy: target === "site" ? { "/api": "http://127.0.0.1:8787" } : undefined,
      headers: target === "app" ? IWA_HEADERS : { "Referrer-Policy": "no-referrer" },
    },
    test: { environment: "node", include: ["tests/**/*.test.ts"] },
    // Unit tests run as the website build.
    ...(process.env.VITEST ? { define: { __TARGET__: JSON.stringify("site"), __APP_VERSION__: JSON.stringify(pkg.version) } } : {}),
  };
});
