import { describe, expect, it } from "vitest";
import { sectionOf } from "@/lib/analytics";

const at = (pathname: string, hash = "") => sectionOf({ pathname, hash });

describe("analytics sections", () => {
  it("keeps known pages, with their language, and drops query strings", () => {
    expect(at("/")).toBe("/");
    expect(at("/", "#/?host=intranet.example&port=443")).toBe("/");
    expect(at("/learn/why-pqc/")).toBe("/learn/why-pqc");
    expect(at("/fr/fix/nginx/")).toBe("/fr/fix/nginx");
    expect(at("/de/")).toBe("/de/");
    expect(at("/findings/CMP-TLS-KX-CLASSICAL/")).toBe("/findings/CMP-TLS-KX-CLASSICAL");
    expect(at("/", "#/privacy?x=1")).toBe("/privacy");
  });
  it("never reports identifiers or shared results", () => {
    expect(at("/", "#/r?d=abcDEF123")).toBe("/shared-result");
    expect(at("/fr/", "#/r?d=abcDEF123")).toBe("/fr/shared-result");
    expect(at("/", "#/asset/3f2a-77")).toBe("/asset");
    expect(at("/secret.example.com/")).toBe("/other");
    expect(at("/fix/nginx/extra/")).toBe("/other");
  });
});
