// Used when the WASM engine has not been built (e.g. the public website build).
export const available = false;
export const wasmUrl = "";
export default async function init(_?: { module_or_path: BufferSource }): Promise<void> {}
export function engineVersion(): string { return "unavailable"; }
export function tlsProbePlan(): string[] { return []; }
export function classify(_: string): string { throw new Error("engine unavailable"); }
export class TlsProbe {
  constructor(_h: string, _g: string) { throw new Error("engine unavailable"); }
  clientHello(): Uint8Array { return new Uint8Array(); }
  feed(_: Uint8Array): string { return ""; }
  eof(): string { return ""; }
  free(): void {}
}
export class SshProbe {
  constructor() { throw new Error("engine unavailable"); }
  clientHello(): Uint8Array { return new Uint8Array(); }
  feed(_: Uint8Array): string { return ""; }
  eof(): string { return ""; }
  outgoing(): Uint8Array { return new Uint8Array(); }
  hasResult(): boolean { return false; }
  free(): void {}
}
