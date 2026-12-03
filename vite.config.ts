import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import webbundle from "rollup-plugin-webbundle";
import * as wbnSign from "wbn-sign";
import { publisher } from "./publisher.config";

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

/** Website CSP. HubSpot domains are allowed only when the contact form is configured as "embed". */
function siteCsp(): string {
  const hs = publisher.contact.mode === "embed" ? " https://*.hsforms.net https://*.hsforms.com https://*.hubspot.com https://*.hs-scripts.com" : "";
  return `default-src 'self'; img-src 'self' data:${hs}; style-src 'self' 'unsafe-inline'; script-src 'self'${hs}; connect-src 'self'${hs}; frame-src 'self'${hs}; base-uri 'none'; form-action 'self'${hs}; object-src 'none'`;
}

function csp(target: "app" | "site", dev: boolean): Plugin {
  return {
    name: "pqc-csp",
    transformIndexHtml(html) {
      // The app gets its CSP from the signed bundle's headers; the dev server needs inline scripts for HMR.
      const tag = target === "site" && !dev ? `<meta http-equiv="Content-Security-Policy" content="${siteCsp()}" />` : "";
      return html.replace("<!--csp-->", tag);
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
    plugins: [react(), tailwindcss(), csp(target, command === "serve"), ...(target === "app" && command === "build" ? signedBundle() : [])],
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
    server: { port: target === "app" ? 5173 : 5174 },
    // `make dev-iwa` serves the production app build with the headers an IWA requires.
    preview: { port: target === "app" ? 5193 : 5194, headers: target === "app" ? IWA_HEADERS : { "Referrer-Policy": "no-referrer" } },
    test: { environment: "node", include: ["tests/**/*.test.ts"] },
  };
});
