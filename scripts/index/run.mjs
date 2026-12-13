// Monthly PQC index runner: checks TLS on port 443 for the top N sites of the Tranco list with the native
// probe (engine/examples/probe.rs) and writes the month's results.
//
//   node scripts/index/run.mjs --top 1000                      (the monthly workflow)
//   node scripts/index/run.mjs --top 20 --out /tmp/index-test   (a small dry run)
//
// What it does to each site: the same ~10 short TLS connections a browser-like checker makes (see the
// website's "How it works"). No page is requested and nothing is sent beyond the handshakes. Sites listed
// in data/index/exclusions.txt are skipped. Politeness: a few sites at a time, in random order, so no
// provider receives a burst. Method and opt-out: docs/index-methodology.md.
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMonth, compact } from "./aggregate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const top = Number(arg("top", "1000"));
const workers = Number(arg("workers", "8"));
const probe = arg("probe", process.env.PROBE || join(root, "engine/target/release/examples/probe"));
const outDir = arg("out", join(root, "data/index"));
const rawPath = arg("raw", join(outDir, "raw.jsonl"));
const month = arg("month", new Date().toISOString().slice(0, 7));
const exclusions = arg("exclude", join(root, "data/index/exclusions.txt"));
const listArg = arg("list", "latest");
const perSiteTimeoutMs = 40_000;

const log = (m) => process.stderr.write(`${m}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch with a few retries: the Tranco API answers 429 when asked too often. */
async function get(url) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: { "User-Agent": "checkmypqc-index (+https://checkmypqc.com/index/)" } });
    if (r.ok) return r;
    if (r.status !== 429 && r.status < 500) throw new Error(`${url}: HTTP ${r.status}`);
    await sleep(2000 * 2 ** i);
  }
  throw new Error(`${url}: too many retries`);
}

/** The Tranco list: its id (so the month can be reproduced) and the top N as [rank, domain]. */
async function tranco() {
  const meta = await (await get(`https://tranco-list.eu/api/lists/date/${listArg}`)).json();
  if (!meta.list_id || meta.failed || meta.available === false) throw new Error(`Tranco list ${listArg} is not available`);
  const csv = await (await get(`https://tranco-list.eu/download/${meta.list_id}/${top}`)).text();
  const rows = csv
    .split("\n")
    .map((l) => l.trim().split(","))
    .filter((p) => p.length === 2 && /^\d+$/.test(p[0]) && /^[a-z0-9.-]+$/.test(p[1]))
    .map(([r, d]) => [Number(r), d]);
  return { id: meta.list_id, date: String(meta.created_on).slice(0, 10), rows };
}

/** Domains that asked not to be scanned or listed (one per line, # comments). */
function excluded() {
  if (!existsSync(exclusions)) return new Set();
  return new Set(
    readFileSync(exclusions, "utf8")
      .split("\n")
      .map((l) => l.replace(/#.*/, "").trim().toLowerCase())
      .filter(Boolean),
  );
}

/** Deterministic shuffle (mulberry32 seeded from the list id) so a month's order is reproducible. */
function shuffled(items, seedText) {
  let a = [...seedText].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0), 1) || 1;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function probeOne(domain) {
  return new Promise((resolve) => {
    execFile(probe, ["--json", "tls", domain, "443"], { timeout: perSiteTimeoutMs, maxBuffer: 8 << 20 }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        resolve(JSON.parse(stdout.trim().split("\n").at(-1)));
      } catch {
        resolve(null);
      }
    });
  });
}

const list = await tranco();
const skip = excluded();
const todo = list.rows.filter(([, d]) => !skip.has(d));
log(`Tranco ${list.id} (${list.date}): ${list.rows.length} sites, ${list.rows.length - todo.length} excluded, ${workers} at a time`);

mkdirSync(outDir, { recursive: true });
const records = [];
let engine = "";
const queue = shuffled(todo, list.id);
let done = 0;
await Promise.all(
  Array.from({ length: workers }, async () => {
    for (let item = queue.pop(); item; item = queue.pop()) {
      const [rank, domain] = item;
      const out = await probeOne(domain);
      engine ||= out?.engine ?? "";
      records.push(compact(out, rank, domain));
      if (++done % 100 === 0) log(`${done}/${todo.length}`);
    }
  }),
);

records.sort((a, b) => a.rank - b.rank);
writeFileSync(rawPath, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
const registry = JSON.parse(readFileSync(join(root, "engine/registry/registry.v2.json"), "utf8")).version;
const data = buildMonth({
  month,
  generated: new Date().toISOString().slice(0, 10),
  engine,
  registry,
  tranco: { id: list.id, date: list.date, top, excluded: list.rows.length - todo.length },
  records,
});
const file = join(outDir, `${month}.json`);
writeFileSync(file, JSON.stringify(data, null, 1) + "\n");
const s = data.summary;
log(`Wrote ${file}: ${s.scanned} scanned, ${s.reachable} reachable, browser gets post-quantum on ${s.browserPq}`);
