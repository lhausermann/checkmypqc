// Fails if any locale misses a key present in en.json, has extra keys, or breaks a {placeholder}.
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../src/i18n/locales/", import.meta.url);
const flat = (o, p = "") =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const load = (f) => new Map(flat(JSON.parse(readFileSync(new URL(f, dir), "utf8"))));
const en = load("en.json");
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
let failed = false;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json")) {
  const l = load(f);
  const problems = [];
  for (const [k, v] of en) {
    if (k.startsWith("meta.")) continue;
    // Plural forms vary by language; require at least the _other form.
    if (/_(one|few|many|two|zero)$/.test(k)) continue;
    if (!l.has(k)) problems.push(`missing ${k}`);
    else if (vars(v) !== vars(l.get(k))) problems.push(`placeholders differ in ${k}`);
  }
  for (const k of l.keys()) {
    const base = k.replace(/_(one|few|many|two|zero|other)$/, "_other");
    if (!en.has(k) && !en.has(base) && !k.startsWith("meta.")) problems.push(`unknown key ${k}`);
  }
  if (problems.length) {
    failed = true;
    console.error(`${f}:\n  ${problems.join("\n  ")}`);
  } else console.log(`${f}: ok (${l.size} keys)`);
}
process.exit(failed ? 1 : 0);
