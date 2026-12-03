import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import webbundle from "rollup-plugin-webbundle";
import * as wbnSign from "wbn-sign";
import { publisher } from "./publisher.config";
import { buildLlms, type Registry } from "./scripts/llms";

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
          ? `<meta http-equiv="Content-Security-Policy" content="${siteCsp()}" />\n    <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for language models (llms.txt)" />`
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
      const registry = JSON.parse(readFileSync(new URL("./engine/registry/registry.v1.json", import.meta.url), "utf8")) as Registry;
      const out = buildLlms({ en, registry, site: publisher, version: pkg.version });
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      emit("llms.txt", out.index);
      emit("llms-full.txt", out.full);
      for (const p of out.pages) emit(`llms/${p.slug}.md`, p.body);
    },
  };
}

function signedBundle(): Plugin[] {
  const keyFile = process.env.IWA_KEY;
  if (!keyFile) return [];
  const key = wbnSign.parsePemKey(readFileSync(keyFile, "utf8"));
  return [
    {
      ...(webbundle({
        baseURL: new wbnSign.WebBundleId(key).serializeWithIsolatedWebAppOrigin(),
        static: { dir: "iwa/public" },
        output: "pqc-check.swbn",
        integrityBlockSign: { strategy: new wbnSign.NodeCryptoSigningStrategy(key) },
        headerOverride: IWA_HEADERS,
      }) as Plugin),
      enforce: "post",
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
