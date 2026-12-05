//! Server-side Matomo tracking (HTTP Tracking API), off unless `MATOMO_URL` and `MATOMO_SITE_ID` are set.
//!
//! Two kinds of hits, both without `token_auth`, so Matomo records this server's address, never the
//! user's:
//! - **MCP calls**, as events: category `MCP`, action = tool, name = the assistant (an allowlisted
//!   short name), with `bots=1` because MCP clients identify as AI agents. Checks add a second event: category `MCP result`, action = verdict, name = finding
//!   IDs. The target (host, port), the share link and the user's IP are **never** sent.
//! - **AI assistants reading the site**: Matomo's AI chatbot tracking (`recMode=1`, Matomo 5.7+),
//!   sent only for page requests whose User-Agent names a known AI assistant. Matomo validates the
//!   agent itself and discards the rest.
//!
//! Hits go through a bounded queue to one background task; a full queue drops them, so a slow
//! Matomo never delays a check. The client is reqwest with rustls (aws-lc-rs), which offers
//! X25519MLKEM768, so these calls get post-quantum key exchange too when Matomo supports it.

use reqwest::Url;
use tokio::sync::mpsc;

pub struct Tracker {
    tx: mpsc::Sender<Url>,
    endpoint: Url,
    site_id: String,
    site_url: String,
}

/// User-Agent tokens of AI assistants and their crawlers. Matomo decides which it supports.
pub const AI_AGENTS: &[&str] = &[
    "ChatGPT-User",
    "OAI-SearchBot",
    "GPTBot",
    "Claude-User",
    "Claude-SearchBot",
    "ClaudeBot",
    "Perplexity-User",
    "PerplexityBot",
    "MistralAI-User",
    "DuckAssistBot",
    "Gemini",
    "Google-CloudVertexBot",
    "Meta-ExternalFetcher",
    "Amazonbot",
    "Applebot",
    "YouBot",
];

pub fn is_ai_agent(ua: &str) -> bool {
    AI_AGENTS.iter().any(|t| ua.contains(t))
}

/// A short, allowlisted name for the MCP client, from its `clientInfo.name` or, failing that, its
/// User-Agent. Arbitrary client strings are never forwarded.
pub fn assistant_name(client: &str, ua: &str) -> &'static str {
    const KNOWN: &[(&str, &str)] = &[
        ("claude-code", "claude-code"),
        ("claude code", "claude-code"),
        ("claude", "claude"),
        ("anthropic", "claude"),
        ("chatgpt", "chatgpt"),
        ("openai", "chatgpt"),
        ("cursor", "cursor"),
        ("grok", "grok"),
        ("visual studio code", "vscode"),
        ("vscode", "vscode"),
        ("copilot", "copilot"),
        ("gemini", "gemini"),
        ("perplexity", "perplexity"),
        ("windsurf", "windsurf"),
        ("zed", "zed"),
        ("goose", "goose"),
        ("smithery", "smithery"),
        ("inspector", "mcp-inspector"),
        ("mcp-remote", "mcp-remote"),
    ];
    for s in [client, ua] {
        let s = s.to_ascii_lowercase();
        if let Some((_, name)) = KNOWN.iter().find(|(k, _)| s.contains(k)) {
            return name;
        }
    }
    "other"
}

impl Tracker {
    pub fn from_env(site_url: &str) -> Option<Self> {
        let base = std::env::var("MATOMO_URL").ok().filter(|s| !s.is_empty())?;
        let site_id = std::env::var("MATOMO_SITE_ID")
            .ok()
            .filter(|s| !s.is_empty())?;
        let endpoint = Url::parse(&base).ok()?.join("matomo.php").ok()?;
        let (tx, mut rx) = mpsc::channel::<Url>(256);
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(5))
            .user_agent(concat!("checkmypqc-server/", env!("CARGO_PKG_VERSION")))
            .build()
            .ok()?;
        tokio::spawn(async move {
            let mut failures = 0u32;
            while let Some(url) = rx.recv().await {
                // Statistics never affect the service. A failure is logged without the URL (which
                // carries the assistant name), and only the first few, so logs stay small.
                let outcome = match client.get(url).send().await {
                    Ok(r) if r.status().is_success() => None,
                    Ok(r) => Some(format!("HTTP {}", r.status().as_u16())),
                    Err(e) => Some(e.without_url().to_string()),
                };
                if let Some(why) = outcome {
                    failures += 1;
                    if failures <= 5 {
                        eprintln!("matomo: hit not delivered: {why}");
                    }
                }
            }
        });
        eprintln!("matomo: server-side tracking on (site {site_id})");
        Some(Self {
            tx,
            endpoint,
            site_id,
            site_url: site_url.trim_end_matches('/').to_string(),
        })
    }

    fn send(&self, url: Url) {
        let _ = self.tx.try_send(url);
    }

    /// One MCP tool call, plus its result for checks.
    pub fn mcp_call(
        &self,
        tool: &str,
        assistant: &str,
        ua: &str,
        result: Option<(&str, Vec<String>)>,
    ) {
        self.send(event_url(
            &self.endpoint,
            &self.site_id,
            &self.site_url,
            ua,
            tool,
            "MCP",
            tool,
            assistant,
        ));
        if let Some((verdict, ids)) = result {
            let name = if ids.is_empty() {
                "none".to_string()
            } else {
                ids.join(",")
            };
            self.send(event_url(
                &self.endpoint,
                &self.site_id,
                &self.site_url,
                ua,
                tool,
                "MCP result",
                verdict,
                &name,
            ));
        }
    }

    /// An AI assistant fetched a page (Matomo AI chatbot tracking, no-visit mode).
    pub fn chatbot_fetch(&self, path: &str, ua: &str, status: u16) {
        self.send(chatbot_url(
            &self.endpoint,
            &self.site_id,
            &self.site_url,
            path,
            ua,
            status,
        ));
    }
}

fn rand() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    n.to_string()
}

#[allow(clippy::too_many_arguments)]
pub fn event_url(
    endpoint: &Url,
    site_id: &str,
    site_url: &str,
    ua: &str,
    tool: &str,
    category: &str,
    action: &str,
    name: &str,
) -> Url {
    let mut u = endpoint.clone();
    u.query_pairs_mut()
        .append_pair("idsite", site_id)
        .append_pair("rec", "1")
        .append_pair("apiv", "1")
        .append_pair("send_image", "0")
        // MCP clients identify as AI agents (Claude-User, ChatGPT-User…), which Matomo drops as
        // bots by default; bots=1 keeps these events.
        .append_pair("bots", "1")
        .append_pair("rand", &rand())
        .append_pair("url", &format!("{site_url}/mcp/{tool}"))
        .append_pair("action_name", &format!("MCP / {tool}"))
        .append_pair("ua", ua)
        .append_pair("e_c", category)
        .append_pair("e_a", action)
        .append_pair("e_n", name);
    u
}

pub fn chatbot_url(
    endpoint: &Url,
    site_id: &str,
    site_url: &str,
    path: &str,
    ua: &str,
    status: u16,
) -> Url {
    let mut u = endpoint.clone();
    u.query_pairs_mut()
        .append_pair("idsite", site_id)
        .append_pair("rec", "1")
        .append_pair("recMode", "1")
        .append_pair("ua", ua)
        .append_pair("url", &format!("{site_url}{path}"))
        .append_pair("http_status", &status.to_string())
        .append_pair("source", "checkmypqc-server");
    u
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ep() -> Url {
        Url::parse("https://stats.example/matomo.php").unwrap()
    }

    #[test]
    fn events_never_carry_the_target() {
        // What the MCP layer passes: tool, assistant, verdict, finding ids. Never host or port.
        let urls = [
            event_url(
                &ep(),
                "5",
                "https://checkmypqc.com",
                "Claude-User",
                "check_pqc",
                "MCP",
                "check_pqc",
                "claude",
            ),
            event_url(
                &ep(),
                "5",
                "https://checkmypqc.com",
                "Claude-User",
                "check_pqc",
                "MCP result",
                "pqc_used",
                "CMP-TLS-TLS12-ACCEPTED",
            ),
        ];
        for u in &urls {
            let q = u.query().unwrap();
            assert!(
                !q.contains("cip=") && !q.contains("token_auth") && !q.contains("uid="),
                "{q}"
            );
            assert!(q.contains("idsite=5") && q.contains("rec=1") && q.contains("bots=1"));
        }
        let pairs: Vec<(String, String)> = urls[0].query_pairs().into_owned().collect();
        assert!(pairs.contains(&("url".into(), "https://checkmypqc.com/mcp/check_pqc".into())));
        assert!(pairs.contains(&("e_n".into(), "claude".into())));
        // The result event keeps the tool's page, with the verdict as the action.
        let pairs: Vec<(String, String)> = urls[1].query_pairs().into_owned().collect();
        assert!(pairs.contains(&("url".into(), "https://checkmypqc.com/mcp/check_pqc".into())));
        assert!(pairs.contains(&("e_a".into(), "pqc_used".into())));
    }

    #[test]
    fn chatbot_hits_use_bot_mode() {
        let u = chatbot_url(
            &ep(),
            "5",
            "https://checkmypqc.com",
            "/llms.txt",
            "Mozilla/5.0; ChatGPT-User/1.0",
            200,
        );
        let pairs: Vec<(String, String)> = u.query_pairs().into_owned().collect();
        assert!(pairs.contains(&("recMode".into(), "1".into())));
        assert!(pairs.contains(&("url".into(), "https://checkmypqc.com/llms.txt".into())));
        assert!(is_ai_agent(
            "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0"
        ));
        assert!(!is_ai_agent("Mozilla/5.0 (Macintosh) Safari/605.1.15"));
    }

    #[test]
    fn assistant_names_are_allowlisted() {
        assert_eq!(assistant_name("claude-ai", ""), "claude");
        assert_eq!(assistant_name("claude-code", ""), "claude-code");
        assert_eq!(assistant_name("", "openai-mcp/1.0"), "chatgpt");
        assert_eq!(assistant_name("Visual Studio Code", ""), "vscode");
        assert_eq!(assistant_name("my-secret-internal-bot", "curl/8"), "other");
    }
}
