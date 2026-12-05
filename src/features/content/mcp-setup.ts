// The MCP endpoint and client setup snippets, shared by the "Use with AI assistants" page and
// /llms/ai.md. Kept free of React imports: scripts/llms.ts reads it at build time.
export const MCP_URL = "https://checkmypqc.com/mcp";

/** Configuration is never translated; the steps around it are (locale keys `aiPage.*`). */
export const MCP_SETUP = {
  claudeCode: `claude mcp add --transport http checkmypqc ${MCP_URL}`,
  claudeCodeProject: JSON.stringify({ mcpServers: { checkmypqc: { type: "http", url: MCP_URL } } }, null, 2),
  cursor: JSON.stringify({ mcpServers: { checkmypqc: { url: MCP_URL } } }, null, 2),
  vscode: JSON.stringify({ servers: { checkmypqc: { type: "http", url: MCP_URL } } }, null, 2),
};
