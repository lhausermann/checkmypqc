// The Isolated Web App is served with `require-trusted-types-for 'script'`, which blocks every
// `innerHTML` assignment of a plain string. UI libraries (for example Radix Select's hidden-scrollbar
// <style>) set innerHTML with static CSS, and without a policy the page stays blank.
//
// This default policy lets through only strings that cannot create elements (no "<"), such as CSS
// text, and rejects everything else. Markup injection stays blocked. The website build has no
// Trusted Types enforcement, so this is a no-op there.
const w = globalThis as unknown as {
  trustedTypes?: { createPolicy(name: string, rules: Record<string, (s: string) => string>): unknown };
};

if (w.trustedTypes) {
  try {
    w.trustedTypes.createPolicy("default", {
      createHTML(input: string) {
        if (input.includes("<")) throw new TypeError("Blocked: markup is not allowed here");
        return input;
      },
    });
  } catch {
    /* a policy named "default" already exists */
  }
}
