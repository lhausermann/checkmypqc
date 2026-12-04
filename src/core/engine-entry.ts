// Re-exports the wasm-pack output and flags it as available.
export { default, engineVersion, tlsProbePlan, classify, TlsProbe, SshProbe } from "../engine-pkg/pqc_engine.js";
// URL of the compiled module, so the loader can fetch the bytes itself (see engine.ts).
export { default as wasmUrl } from "../engine-pkg/pqc_engine_bg.wasm?url";
export const available = true;
