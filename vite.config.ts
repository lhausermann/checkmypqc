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
import { buildCatalog } from "./scripts/catalog";
import { buildStaticPages, LOCALES } from "./scripts/static-pages";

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

/** Website only: canonical URL, description, social cards and structured data for the app's home page. */
function siteHead(): string {
  const base = publisher.siteUrl.replace(/\/$/, "");
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${base}/#org`, name: publisher.name, url: publisher.url },
      { "@type": "WebSite", "@id": `${base}/#site`, url: `${base}/`, name: "checkmypqc.com", publisher: { "@id": `${base}/#org` } },
      {
        "@type": "WebApplication",
        "@id": `${base}/#app`,
        name: "checkmypqc.com",
        url: `${base}/`,
        description: "Check whether a website or SSH server uses post-quantum cryptography, with a live handshake, and how to fix it.",
        applicationCategory: "SecurityApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        publisher: { "@id": `${base}/#org` },
      },
    ],
  };
  const desc = "Free post-quantum checker: see whether browsers get post-quantum key exchange (X25519MLKEM768) with your website or SSH server, and how to fix it.";
  return [
    `<link rel="canonical" href="${base}/" />`,
    `<meta name="description" content="${desc}" />`,
    `<meta property="og:type" content="website" /><meta property="og:title" content="checkmypqc.com: post-quantum checker" /><meta property="og:description" content="${desc}" /><meta property="og:url" content="${base}/" /><meta property="og:image" content="${base}/og.png" /><meta name="twitter:card" content="summary" />`,
    `<script type="application/ld+json">${JSON.stringify(ld).replaceAll("<", "\\u003c")}</script>`,
  ].join("\n    ");
}

function csp(target: "app" | "site", dev: boolean): Plugin {
  return {
    name: "pqc-csp",
    transformIndexHtml(html) {
      // The app gets its CSP from the signed bundle's headers; the dev server needs inline scripts for HMR.
      const tag =
        target === "site" && !dev
          ? `<meta http-equiv="Content-Security-Policy" content="${siteCsp()}" />\n    <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for language models (llms.txt)" />\n    ${siteHead()}`
          : "";
      return html.replace("<!--csp-->", tag);
    },
    generateBundle() {
      if (target === "site" && !dev) this.emitFile({ type: "asset", fileName: "csp.txt", source: siteCsp() + "; frame-ancestors 'none'\n" });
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
      // Read by the check server's MCP endpoint (server/src/mcp.rs).
      emit("mcp/catalog.json", JSON.stringify(buildCatalog({ en, site: publisher, version: pkg.version }), null, 1) + "\n");
      // Crawlable answer pages in every language, sitemap.xml, robots.txt (scripts/static-pages.ts).
      const dicts = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(new URL(`./src/i18n/locales/${l}.json`, import.meta.url), "utf8"))]));
      const today = new Date().toISOString().slice(0, 10);
      // Monthly PQC index data (scripts/index/run.mjs); none yet means no index pages.
      const indexDir = new URL("./data/index/", import.meta.url);
      const index = existsSync(indexDir)
        ? readdirSync(indexDir).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).map((f) => JSON.parse(readFileSync(new URL(f, indexDir), "utf8")))
        : [];
      for (const f of buildStaticPages({ dicts: dicts as never, registry, site: publisher, version: pkg.version, today, analytics: publisher.analytics, index })) emit(f.path, f.content);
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
    plugins: [react(), tailwindcss(), csp(target, command === "serve"), ...(target === "site" && command === "build" ? [llms()] : []), ...(target === "app" && command === "build" ? signedBundle() : [])],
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
