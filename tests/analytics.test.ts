import { describe, expect, it } from "vitest";
import { sectionOf } from "@/lib/analytics";

describe("analytics sections", () => {
  it("keeps known sections and drops query strings", () => {
    expect(sectionOf("")).toBe("/");
    expect(sectionOf("#/?host=intranet.example&port=443")).toBe("/");
    expect(sectionOf("#/learn/why-pqc")).toBe("/learn/why-pqc");
    expect(sectionOf("#/privacy?x=1")).toBe("/privacy");
  });
  it("never reports identifiers or shared results", () => {
    expect(sectionOf("#/r?d=abcDEF123")).toBe("/shared-result");
    expect(sectionOf("#/asset/3f2a-77")).toBe("/asset");
    expect(sectionOf("#/secret.example.com")).toBe("/other");
  });
});
