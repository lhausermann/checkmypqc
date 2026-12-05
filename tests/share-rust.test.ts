import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeShare } from "../src/core/share";

// A share link produced by the check server's MCP tool (server/src/mcp.rs `share_link`) for
// checkmypqc.com. The website must open links made in Rust exactly like its own.
const link = readFileSync(new URL("./fixtures/rust-share-link.txt", import.meta.url), "utf8").trim();

describe("share links from the MCP server", () => {
  it("decode with the website's own decoder", async () => {
    const d = new URL(link).hash.replace(/^#\/r\?d=/, "");
    const r = await decodeShare(d);
    expect(r).not.toBeNull();
    expect(r!.asset).toMatchObject({ protocol: "tls", host: "checkmypqc.com", port: 443 });
    expect(r!.obs.classification.verdict).toBe("pqc_used");
    expect(r!.obs.excerpt).toBeUndefined();
  });
});
