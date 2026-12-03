import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publisher } from "@publisher";
import { buildLlms, type Registry } from "../scripts/llms";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const out = buildLlms({
  en: read("../src/i18n/locales/en.json"),
  registry: read("../engine/registry/registry.v1.json") as Registry,
  site: publisher,
  version: "0.0.0-test",
});

describe("llms.txt", () => {
  it("follows the llmstxt.org shape: H1, summary quote, H2 sections of tight link lists", () => {
    const lines = out.index.split("\n");
    expect(lines[0]).toBe("# checkmypqc.com");
    expect(out.index).toMatch(/\n> .+/);
    expect(out.index).toContain("## Learn");
    // no blank line between two list items
    expect(out.index).not.toMatch(/^- .*\n\n- /m);
  });

  it("links to a markdown page that exists for every /llms/ link", () => {
    const slugs = new Set(out.pages.map((p) => p.slug));
    const linked = [...out.index.matchAll(/\/llms\/([a-z-]+)\.md/g)].map((m) => m[1]);
    expect(linked.length).toBeGreaterThanOrEqual(8);
    for (const s of linked) expect(slugs.has(s)).toBe(true);
  });

  it("leaves no unresolved placeholders and no site-internal markup", () => {
    for (const text of [out.index, out.full, ...out.pages.map((p) => p.body)]) {
      expect(text).not.toMatch(/\{[a-zA-Z]+\}/);
      expect(text).not.toMatch(/<[a-z]+[ >]/i);
    }
  });

  it("full text contains every page, and the registry covers the headline algorithm", () => {
    for (const p of out.pages) expect(out.full).toContain(`# ${p.title}`);
    expect(out.full).toContain("X25519MLKEM768");
    expect(out.full).toContain("0x11EC");
  });

  it("states privacy facts that match the notice and carries no tracking parameters", () => {
    expect(out.full).toMatch(/Matomo/);
    expect(out.full).not.toMatch(/utm_|\?ref=/);
  });
});
