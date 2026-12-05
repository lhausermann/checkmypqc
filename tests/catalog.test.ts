import { describe, expect, it } from "vitest";
import en from "../src/i18n/locales/en.json";
import { publisher } from "@publisher";
import { buildCatalog } from "../scripts/catalog";
import { FINDING_IDS } from "../src/features/fix/findings";
import { GUIDES } from "../src/features/fix/guides";

describe("MCP catalog", () => {
  const c = buildCatalog({ en, site: publisher, version: "0.0.0" });

  it("covers every finding and every guide, with texts and no placeholders", () => {
    expect(c.findings.map((f) => f.id)).toEqual(FINDING_IDS);
    expect(c.guides.map((g) => g.id)).toEqual(GUIDES.map((g) => g.id));
    const text = JSON.stringify(c);
    expect(text).not.toMatch(/\{target\}|\{publisher\}|\{version\}/);
    for (const f of c.findings) expect(f.title.length && f.body.length).toBeTruthy();
  });

  it("keeps the sources the result cards link to", () => {
    const p256 = c.findings.find((f) => f.id === "CMP-TLS-CERT-CA-P256")!;
    expect(p256.source).toBe("https://blog.google/security/keeping-https-connections-safe-in-chrome/");
    expect(c.guides.every((g) => g.source.startsWith("https://") && /^\d{4}-\d{2}-\d{2}$/.test(g.checked))).toBe(true);
  });

  it("points to the public site, not to a tracking URL", () => {
    expect(c.site.url).toBe("https://checkmypqc.com");
    expect(JSON.stringify(c.site)).not.toMatch(/utm_|mtm_|pk_/);
  });
});
