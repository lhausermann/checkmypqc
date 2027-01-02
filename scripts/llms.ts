// Builds the LLM-friendly files for the website from the same sources the pages use
// (English locale strings, the algorithm registry and the migration sources), so they never go stale:
//   /llms.txt              index in the llmstxt.org format
//   /llms-full.txt         every page below in one file
//   /llms/<slug>.md        one clean markdown page per topic (the site itself uses hash routes,
//                          which crawlers and language models cannot read)
import { CHECKED_ON, MIGRATION } from "../src/features/content/migration";
import { COLUMNS, ROWS, upcoming } from "../src/features/content/timeline";
import { NEWS } from "../src/features/content/news";
import { FINDING_IDS, FINDINGS, SHARED_SOURCES } from "../src/features/fix/findings";
import { GUIDES, GUIDE_GROUPS, type Guide } from "../src/features/fix/guides";
import { REFERENCE_GROUPS, REFERENCES } from "../src/features/content/references";
import { MCP_SETUP, MCP_URL } from "../src/features/content/mcp-setup";

type Dict = { [key: string]: Dict | string };

interface TlsEntry { id: string; code: number; type: string; maturity: string; probe: string; verdict: string; source: string }
interface SshEntry { id: string; type: string; maturity: string; verdict: string; source: string }
export interface Registry { version: string; updated: string; tls: TlsEntry[]; ssh: SshEntry[] }

export interface LlmsInput {
  en: Dict;
  registry: Registry;
  site: { name: string; url: string; siteUrl: string; sourceUrl: string; releasesUrl: string };
  version: string;
  /** Language of `en` (the dictionary may be any locale; used for dates). Default "en". */
  locale?: string;
}

export interface LlmsPage { slug: string; title: string; description: string; body: string }
export interface LlmsOutput { index: string; full: string; pages: LlmsPage[] }

const VERDICTS = ["pqc_used", "pqc_supported", "classical", "experimental", "unknown"] as const;

export function buildLlms({ en, registry, site, version, locale = "en" }: LlmsInput): LlmsOutput {
  const base = site.siteUrl.replace(/\/$/, "");
  const get = (key: string): string => {
    let cur: Dict | string | undefined = en;
    for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
    if (typeof cur !== "string") throw new Error(`llms: missing string "${key}"`);
    return cur
      .replaceAll("{publisher}", site.name)
      .replace(/^\{target\}/, "The service")
      .replaceAll("{target}", "the service")
      .replaceAll("{version}", registry.version);
  };
  const fmtDate = (d: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
  const cell = (s: string) => s.replaceAll("|", "\\|");

  const pages: LlmsPage[] = [];
  const add = (slug: string, title: string, description: string, body: string[]) =>
    pages.push({ slug, title, description, body: body.join("\n\n").trim() });

  add("about", get("about.title"), "Who makes checkmypqc.com and why it is free.", [
    get("about.p1"),
    get("about.p2"),
    get("about.p3"),
    `- Publisher: [${site.name}](${site.url})`,
    `- Source code: ${site.sourceUrl}`,
    `- Licence: Apache-2.0`,
  ]);

  add("how-it-works", get("learnMenu.howItWorks"), get("learnMenu.howItWorksDesc"), [
    `## ${get("check.stepsTitle")}`,
    [1, 2, 3, 4].map((n) => `${n}. ${get(`how.step${n}`)}`).join("\n"),
    `## ${get("how.detailTitle")}`,
    get("how.detailTls"),
    get("how.detailSsh"),
    `## ${get("how.privateTitle")}`,
    get("how.privateLead"),
    [1, 2, 3, 4, 5].map((n) => `- ${get(`how.private${n}`)}`).join("\n"),
    get("how.verify"),
  ]);

  add("why-pqc", get("learnMenu.whyPqc"), get("learnMenu.whyPqcDesc"), [
    get("why.p1"),
    `## ${get("why.hndlTitle")}`,
    get("why.hndl"),
    `## ${get("why.kexTitle")}`,
    get("why.kex"),
    `## ${get("why.hybridTitle")}`,
    get("why.hybrid"),
  ]);

  const groupTitle = { groupStandards: "migration.groupStandards", groupUs: "migration.groupUs", groupEurope: "migration.groupEurope", groupOther: "migration.groupOther" } as const;
  add("timeline", get("timeline.title"), get("learnMenu.migrationDesc"), [
    get("timeline.lead"),
    `## ${get("timeline.rulerTitle")}`,
    upcoming()
      .map((m) => `- **${fmtDate(m.date)}**, ${get(`timeline.lane.${m.lane}`)}: ${get(`timeline.m.${m.key}`)} (${m.url})`)
      .join("\n"),
    `## ${get("timeline.matrixTitle")}`,
    get("timeline.matrixLead"),
    [
      `| ${get("timeline.col.algorithm")} | ${COLUMNS.map((c) => get(`timeline.col.${c.key}`)).join(" | ")} | ${get("timeline.col.check")} |`,
      `|${" --- |".repeat(COLUMNS.length + 2)}`,
      ...ROWS.map(
        (r) =>
          `| \`${r.name}\` (${get(`timeline.use.${r.use}`)}) | ${COLUMNS.map((c) => get(`timeline.status.${r.cells[c.key]}`)).join(" | ")} | ${r.check === "pass" ? get("timeline.noFinding") : `\`${r.check}\``} |`,
      ),
    ].join("\n"),
    `${get("timeline.matrixNote")} ${COLUMNS.map((c) => `${get(`timeline.col.${c.key}`)}: ${c.url}`).join("; ")}.`,
    `## ${get("timeline.sourcesTitle")}`,
    ...MIGRATION.flatMap((g) => [
      `### ${get(groupTitle[g.group])}`,
      g.items
        .map((i) =>
          [
            `#### ${get(`migration.items.${i.key}.title`)}`,
            `${i.issuer}, ${fmtDate(i.date)}. ${get(`migration.items.${i.key}.body`)}`,
            `${get("static.source")}: ${i.url} (${get("fix.checked").replace("{date}", fmtDate(i.checked ?? CHECKED_ON))})${i.secondary ? `. ${get("migration.secondary")}` : ""}`,
          ].join("\n\n"),
        )
        .join("\n\n"),
    ]),
    get("migration.disclaimer"),
  ]);

  add("news", get("news.title"), get("news.lead"), [
    `${get("news.feed")}: ${base}/news/feed.xml`,
    NEWS.map((n) => `- **${fmtDate(n.date)}: ${get(`news.items.${n.key}.title`)}.** ${get(`news.items.${n.key}.body`)} ${base}${n.path}/`).join("\n"),
  ]);

  add("next-steps", get("learnMenu.nextSteps"), get("learnMenu.nextStepsDesc"), [
    get("next.lead"),
    [1, 2, 3, 4, 5, 6].map((n) => `${n}. **${get(`next.i${n}t`)}** ${get(`next.i${n}`)}`).join("\n"),
  ]);

  const step = (g: Guide, mode: "transition" | "require") => {
    const st = g[mode];
    if (!st) return [`**${get(`fix.mode.${mode}`)}:** ${get("fix.noRequire")}`];
    return [
      `**${get(`fix.mode.${mode}`)}**${st.file ? ` (\`${st.file}\`)` : ""}`,
      ...(st.code ? ["```\n" + st.code + "\n```"] : []),
      ...(st.note ? [get(`guide.${g.id}.${mode}`)] : []),
    ];
  };
  add("fix", get("learnMenu.fix"), get("learnMenu.fixDesc"), [
    get("fixPage.lead"),
    `## ${get("fixPage.modesTitle")}`,
    get("fixPage.transition"),
    get("fixPage.require"),
    get("fixPage.check"),
    `## ${get("fixPage.findingsTitle")}`,
    get("fixPage.findingsLead"),
    FINDING_IDS.map((id) => {
      const src = FINDINGS[id].source;
      const also = (FINDINGS[id].also ?? []).map((k) => `[${get(`findingSource.${k}`)}](${SHARED_SOURCES[k]})`).join(", ");
      return `- \`${id}\` (${get(`fix.severity.${FINDINGS[id].severity}`)}): **${get(`finding.${id}.title`)}.** ${get(`finding.${id}.body`)}${src ? ` ${get("static.source")}: [${get(`finding.${id}.source`)}](${src}).` : ""}${also ? ` ${get("findingSource.also")}: ${also}.` : ""}`;
    }).join("\n"),
    ...GUIDE_GROUPS.flatMap((group) => [
      `## ${get(`fix.group.${group}`)}`,
      ...GUIDES.filter((g) => g.group === group).flatMap((g) => [
        `### ${g.name}`,
        `${get("fix.needs")}: ${g.needs}`,
        ...step(g, "transition"),
        ...step(g, "require"),
        `${get("fix.source")}: ${g.source} (${get("fix.checked").replace("{date}", fmtDate(g.checked))})`,
      ]),
    ]),
    get("fixPage.disclaimer"),
  ]);

  add("scope", get("learnMenu.scope"), get("learnMenu.scopeDesc"), [get("scope.p1"), get("scope.p2"), get("scope.p3")]);

  add("verdicts", "What the results mean", "The five verdicts and the kinds of evidence behind them.", [
    "Every check ends in one of five verdicts. A verdict is about the key exchange only (what protects the data in transit against later decryption), not about certificates or signatures.",
    ...VERDICTS.map((v) =>
      [`## ${get(`verdict.${v}.label`)}`, `**${get(`verdict.${v}.title`)}.** ${get(`verdict.${v}.summary`)}`, `What to do: ${get(`verdict.${v}.next`)}`].join("\n\n"),
    ),
    "## Measurement types",
    [
      `- **${get("measurement.completed")}:** the TLS handshake finished with one offered method, and the server's Finished message was verified, which proves the server really used it.`,
      `- **${get("measurement.capability")}:** the server accepted a post-quantum offer but replied with a HelloRetryRequest, so the exchange itself was not completed.`,
      `- **${get("measurement.advertised")}:** for SSH, the list of key-exchange methods the server announces; the exchange is not completed, so SSH results are "supported", never "used".`,
    ].join("\n"),
    get("scope.p1"),
  ]);

  const tlsRows = registry.tls.map(
    (r) => `| ${cell(r.id)} | ${r.code} (0x${r.code.toString(16).toUpperCase().padStart(4, "0")}) | ${get(`registry.type.${r.type}`)} | ${get(`registry.maturity.${r.maturity}`)} | ${get(`registry.says.${r.verdict}`)} | ${r.source} |`,
  );
  const sshRows = registry.ssh.map(
    (r) => `| ${cell(r.id)} | ${get(`registry.type.${r.type}`)} | ${get(`registry.maturity.${r.maturity}`)} | ${get(`registry.says.${r.verdict}`)} | ${r.source} |`,
  );
  add("algorithms", get("registry.title"), get("registry.description"), [
    `Registry v${registry.version}, updated ${fmtDate(registry.updated)}.`,
    `## ${get("registry.tabTls")}`,
    [`| Identifier | Code point | Type | Maturity | Result when seen | Source |`, `| --- | --- | --- | --- | --- | --- |`, ...tlsRows].join("\n"),
    `## ${get("registry.tabSsh")}`,
    [`| Identifier | Type | Maturity | Result when seen | Source |`, `| --- | --- | --- | --- | --- |`, ...sshRows].join("\n"),
  ]);

  const privacyKeys = ["local", "network", "share", "mcp", "host", "analytics", "none", "contact"] as const;
  add("privacy", get("privacy.title"), "What stays on your device, what the online checker sees, and what we do not do.", [
    get("privacy.lead"),
    ...privacyKeys.flatMap((k) => [`## ${get(`privacy.${k}Title`)}`, get(`privacy.${k}`), ...(k === "network" ? [get("privacy.privateApp")] : [])]),
    `## ${get("privacy.controlTitle")}`,
    get("privacy.control"),
  ]);

  add("ai", get("learnMenu.ai"), get("learnMenu.aiDesc"), [
    get("aiPage.lead"),
    `## ${get("aiPage.endpointTitle")}`,
    `\`${MCP_URL}\` (MCP, Streamable HTTP, no sign-in). ${get("aiPage.endpoint")}`,
    `## ${get("aiPage.toolsTitle")}`,
    [`- \`check_pqc\`: ${get("aiPage.toolCheck")}`, `- \`get_fix_guide\`: ${get("aiPage.toolGuide")}`, `- \`explain_finding\`: ${get("aiPage.toolExplain")}`].join("\n"),
    `## ${get("aiPage.setupTitle")}`,
    "### Claude Code",
    "```\n" + MCP_SETUP.claudeCode + "\n```",
    get("aiPage.claudeCodeProject"),
    "```json\n" + MCP_SETUP.claudeCodeProject + "\n```",
    "### Claude (claude.ai, Claude Desktop)",
    get("aiPage.claudeApp"),
    "### ChatGPT",
    get("aiPage.chatgpt"),
    "### Cursor / Grok Build (`~/.cursor/mcp.json`)",
    "```json\n" + MCP_SETUP.cursor + "\n```",
    "### VS Code (`.vscode/mcp.json`)",
    "```json\n" + MCP_SETUP.vscode + "\n```",
    `## ${get("aiPage.promptsTitle")}`,
    [1, 2, 3, 4].map((n) => `- "${get(`aiPage.prompt${n}`)}"`).join("\n"),
    `## ${get("aiPage.privacyTitle")}`,
    get("aiPage.privacy"),
    get("aiPage.limits"),
  ]);

  add("references", get("learnMenu.references"), get("learnMenu.referencesDesc"), [
    get("refsPage.lead"),
    ...REFERENCE_GROUPS.flatMap((group) => [
      `## ${get(`refsPage.group.${group}`)}`,
      REFERENCES.filter((r) => r.group === group)
        .map((r) => `- [${r.title}](${r.url}). ${r.publisher}${r.date ? `, ${fmtDate(r.date)}` : ""}. ${get(`refs.${r.id}`)}`)
        .join("\n"),
    ]),
    get("refsPage.more"),
  ]);

  const pageUrl = (p: LlmsPage) => `${base}/llms/${p.slug}.md`;
  const render = (p: LlmsPage) => `# ${p.title}\n\n> ${p.description}\n\n${p.body}\n\nCanonical site: ${base}/\n`;

  const summary = `${get("app.name")} is a free tool by ${site.name} that checks whether a website (TLS 1.3) or an SSH server uses post-quantum key exchange, such as X25519MLKEM768 or mlkem768x25519-sha256.`;
  const notes = [
    "Key facts:",
    "- Results: PQC used (a hybrid exchange completed), PQC supported (accepted or advertised), Classical only, Experimental (draft algorithm only), Could not check.",
    "- Two ways to check: online in one click (the service name is sent to the checker and not logged), or with the private app, which runs on the user's own device and sends nothing to us.",
    "- Saved services and results stay in the user's browser. Share links keep the result inside the URL fragment.",
    "- Content is English; the site itself is also available in French, German, Spanish, Italian and Dutch.",
  ].join("\n");

  const line = (p: LlmsPage) => `- [${p.title}](${pageUrl(p)}): ${p.description}`;
  const bySlug = (...slugs: string[]) => slugs.map((s) => pages.find((p) => p.slug === s)!);
  const list = (...items: string[]) => items.join("\n");
  const index =
    [
      `# ${get("app.name")}`,
      `> ${summary} Free, open source (Apache-2.0), no account.`,
      notes,
      `## Check a service`,
      list(
        `- [Online check](${base}/): enter a website or SSH server and read the result.`,
        `- [Private app](${base}/install/): checks that never leave your device (Chrome, preview).`,
      ),
      `## Learn`,
      list(...bySlug("how-it-works", "why-pqc", "timeline", "news", "next-steps", "fix", "ai", "scope", "references").map(line)),
      `## Reference`,
      list(...bySlug("verdicts", "algorithms").map(line)),
      `## Project`,
      list(
        ...bySlug("about", "privacy").map(line),
        `- [Source code](${site.sourceUrl}): Rust engine, website and server.`,
        `- [Releases](${site.releasesUrl}): the private app bundle.`,
      ),
      `## Optional`,
      list(
        `- [Full text of all pages](${base}/llms-full.txt): everything above in one file.`,
        `- [${site.name}](${site.url}): the venture studio behind the project.`,
      ),
    ].join("\n\n") + "\n";

  const full =
    [`# ${get("app.name")} (full text)`, `> ${summary}`, `Version ${version}. ${notes}`, ...pages.map((p) => `---\n\nSource: ${pageUrl(p)}\n\n${render(p)}`)].join("\n\n") + "\n";

  return { index, full, pages: pages.map((p) => ({ ...p, body: render(p) })) };
}
