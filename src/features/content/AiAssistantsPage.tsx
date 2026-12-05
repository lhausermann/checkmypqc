import { Snippet } from "@/features/fix/FixPanel";
import { useI18n } from "@/i18n";
import { MCP_SETUP, MCP_URL } from "./mcp-setup";
import { Prose } from "./pages";

/** Learn → Use with AI assistants: the MCP server, how to add it, and what it shares. */
export function AiAssistantsPage() {
  const { t } = useI18n();
  const h2 = "text-xl font-semibold";
  return (
    <Prose title={t("aiPage.title")} lead={t("aiPage.lead")}>
      <section className="flex flex-col gap-2">
        <h2 className={h2}>{t("aiPage.endpointTitle")}</h2>
        <Snippet code={MCP_URL} file="MCP (Streamable HTTP)" />
        <p className="text-sm text-muted-foreground">{t("aiPage.endpoint")}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>{t("aiPage.toolsTitle")}</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          <li><code>check_pqc</code>: {t("aiPage.toolCheck")}</li>
          <li><code>get_fix_guide</code>: {t("aiPage.toolGuide")}</li>
          <li><code>explain_finding</code>: {t("aiPage.toolExplain")}</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("aiPage.setupTitle")}</h2>
        <h3 className="font-medium">Claude Code</h3>
        <Snippet code={MCP_SETUP.claudeCode} file="terminal" />
        <p className="text-sm text-muted-foreground">{t("aiPage.claudeCodeProject")}</p>
        <Snippet code={MCP_SETUP.claudeCodeProject} file=".mcp.json" />
        <h3 className="font-medium">Claude (claude.ai, Claude Desktop)</h3>
        <p className="text-sm">{t("aiPage.claudeApp")}</p>
        <h3 className="font-medium">ChatGPT</h3>
        <p className="text-sm">{t("aiPage.chatgpt")}</p>
        <h3 className="font-medium">Cursor / Grok Build</h3>
        <Snippet code={MCP_SETUP.cursor} file="~/.cursor/mcp.json" />
        <h3 className="font-medium">VS Code</h3>
        <Snippet code={MCP_SETUP.vscode} file=".vscode/mcp.json" />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>{t("aiPage.promptsTitle")}</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {[1, 2, 3, 4].map((n) => (
            <li key={n}>“{t(`aiPage.prompt${n}`)}”</li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>{t("aiPage.privacyTitle")}</h2>
        <p>{t("aiPage.privacy")}</p>
        <p className="text-sm text-muted-foreground">{t("aiPage.limits")}</p>
      </section>
    </Prose>
  );
}
