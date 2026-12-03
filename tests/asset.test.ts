import { describe, expect, it } from "vitest";
import { displayHost, formatTarget, parseAssetInput } from "../src/core/asset";

const ok = (raw: string, o?: Parameters<typeof parseAssetInput>[1]) => {
  const r = parseAssetInput(raw, o);
  if (!r.ok) throw new Error(`expected ok for ${raw}, got ${r.error}`);
  return r;
};
const err = (raw: string) => {
  const r = parseAssetInput(raw);
  if (r.ok) throw new Error(`expected error for ${raw}`);
  return r.error;
};

describe("parseAssetInput", () => {
  it("bare host defaults to TLS 443", () => {
    expect(ok("Example.COM").asset).toMatchObject({ protocol: "tls", host: "example.com", port: 443, sni: "example.com" });
  });
  it("strips path, query and fragment from https URLs", () => {
    const r = ok("https://example.com/path?token=secret#x");
    expect(r.asset.key).toBe("tls|example.com|443|example.com");
    expect(r.stripped).toBe(true);
    expect(JSON.stringify(r.asset)).not.toContain("secret");
  });
  it("ssh:// selects SSH on 22", () => {
    expect(ok("ssh://git.example.org").asset).toMatchObject({ protocol: "ssh", port: 22, sni: undefined });
    expect(ok("ssh://git.example.org:2222").asset.port).toBe(2222);
  });
  it("keeps explicit ports, including 443", () => {
    expect(ok("example.com:8443").asset.port).toBe(8443);
    expect(ok("https://example.com:443/").asset.port).toBe(443);
  });
  it("bare host on port 22 is SSH", () => {
    expect(ok("example.com:22").asset.protocol).toBe("ssh");
  });
  it("rejects credentials, unsupported schemes and invalid ports", () => {
    expect(err("https://user:pw@example.com")).toBe("credentials");
    expect(err("ssh://root@example.com")).toBe("credentials");
    expect(err("ftp://example.com")).toBe("scheme");
    expect(err("http://example.com")).toBe("scheme");
    expect(err("example.com:70000")).toBe("host");
    expect(err("example.com:0")).toBe("port");
    expect(err("")).toBe("empty");
    expect(err("exa mple.com")).toBe("host");
    expect(err("999.1.1.1")).toBe("host");
  });
  it("handles IDN and IPv6", () => {
    const r = ok("bücher.example");
    expect(r.asset.host).toBe("xn--bcher-kva.example");
    expect(displayHost(r.asset.host)).toBe("bücher.example");
    const v6 = ok("[2001:db8::1]:22").asset;
    expect(v6).toMatchObject({ host: "2001:db8::1", port: 22, protocol: "ssh", sni: undefined });
    expect(formatTarget(v6)).toBe("[2001:db8::1]:22");
    expect(ok("192.0.2.1").asset.sni).toBeUndefined();
  });
  it("deduplicates equivalent inputs", () => {
    expect(ok("https://EXAMPLE.com/a").asset.key).toBe(ok("example.com.").asset.key);
  });
  it("applies protocol/port overrides", () => {
    expect(ok("example.com", { protocol: "ssh" }).asset).toMatchObject({ protocol: "ssh", port: 22 });
    expect(ok("example.com", { port: 8443 }).asset.port).toBe(8443);
  });
});
