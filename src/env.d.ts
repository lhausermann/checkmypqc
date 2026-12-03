/// <reference types="vite/client" />
declare const __TARGET__: "app" | "site";
declare const __APP_VERSION__: string;

declare module "@engine" {
  export * from "@/core/engine-stub";
  export { default } from "@/core/engine-stub";
}

// Direct Sockets (Isolated Web Apps only). https://wicg.github.io/direct-sockets/
interface TCPSocketOpenInfo {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  remoteAddress: string;
  remotePort: number;
}
interface TCPSocketOptions {
  noDelay?: boolean;
  keepAliveDelay?: number;
}
declare class TCPSocket {
  constructor(remoteAddress: string, remotePort: number, options?: TCPSocketOptions);
  readonly opened: Promise<TCPSocketOpenInfo>;
  readonly closed: Promise<void>;
  close(): Promise<void>;
}
