//! Remote MCP server at `/mcp` (Streamable HTTP, stateless, JSON responses).
//!
//! Three read-only tools answer one question better than a chat model can: is this service
//! post-quantum, and how do I fix it?
//! - `check_pqc` runs the same live check as `POST /api/check` (same guard, same engine).
//! - `get_fix_guide` and `explain_finding` read `mcp/catalog.json`, which the website build writes
//!   from the same sources as the site (scripts/catalog.ts), so answers and pages never disagree.
//!
//! Privacy: as for the website's online check, the target is never logged or stored. Matomo receives
//! the tool name, the assistant's name and, for checks, the verdict and finding IDs: never the target
//! (see `matomo`).

use crate::matomo::{assistant_name, Tracker};
use crate::{client_ip, run_check, AppState, CheckError};
use axum::extract::ConnectInfo;
use axum::http::request::Parts;
use base64::Engine as _;
use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock, Implementation, ServerCapabilities, ServerConfig};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::Arc;

/// `mcp/catalog.json`, written by the website build (scripts/catalog.ts).
#[derive(Debug, Deserialize)]
pub struct Catalog {
    pub version: String,
    pub site: Site,
    pub verdicts: std::collections::HashMap<String, VerdictText>,
    pub reasons: std::collections::HashMap<String, String>,
    pub modes: Modes,
    pub findings: Vec<FindingText>,
    pub guides: Vec<Guide>,
}

#[derive(Debug, Deserialize)]
pub struct Site {
    pub url: String,
    #[serde(rename = "fixGuides")]
    pub fix_guides: String,
    #[serde(default)]
    pub timeline: Option<String>,
    pub updates: String,
    pub advisory: String,
    pub privacy: String,
}

#[derive(Debug, Deserialize)]
pub struct VerdictText {
    pub label: String,
    pub title: String,
    pub next: String,
}

#[derive(Debug, Deserialize)]
pub struct Modes {
    pub transition: ModeText,
    pub require: RequireText,
}

#[derive(Debug, Deserialize)]
pub struct ModeText {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Deserialize)]
pub struct RequireText {
    pub title: String,
    pub text: String,
    pub warning: std::collections::HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
pub struct FindingText {
    pub id: String,
    pub protocol: String,
    pub severity: String,
    pub fix: Option<String>,
    pub title: String,
    pub body: String,
    pub source: Option<String>,
    #[serde(rename = "sourceLabel")]
    pub source_label: Option<String>,
    /// Shared sources that back the finding too (NIST, ANSSI).
    #[serde(default)]
    pub also: Vec<LinkText>,
}

#[derive(Debug, Deserialize, Clone)]
pub struct LinkText {
    pub url: String,
    pub label: String,
}

impl FindingText {
    /// "Source: A, url. Also: B, url; C, url." for one line of text.
    fn sources_line(&self) -> Option<String> {
        let mut parts = Vec::new();
        if let (Some(src), Some(label)) = (&self.source, &self.source_label) {
            parts.push(format!("Source: {label}, {src}."));
        }
        if !self.also.is_empty() {
            let also: Vec<String> = self
                .also
                .iter()
                .map(|l| format!("{}, {}", l.label, l.url))
                .collect();
            parts.push(format!("Also: {}.", also.join("; ")));
        }
        (!parts.is_empty()).then(|| parts.join(" "))
    }
}

#[derive(Debug, Deserialize)]
pub struct Guide {
    pub id: String,
    pub name: String,
    pub group: String,
    pub protocol: String,
    pub needs: String,
    pub source: String,
    pub checked: String,
    pub transition: Option<Step>,
    pub require: Option<Step>,
}

#[derive(Debug, Deserialize)]
pub struct Step {
    pub file: Option<String>,
    pub code: Option<String>,
    pub note: Option<String>,
}

impl Catalog {
    pub fn load(site_dir: &str) -> Option<Self> {
        let text = std::fs::read_to_string(format!("{site_dir}/mcp/catalog.json")).ok()?;
        serde_json::from_str(&text).ok()
    }
    fn finding(&self, id: &str) -> Option<&FindingText> {
        let id = id.trim().to_ascii_uppercase();
        self.findings.iter().find(|f| f.id == id)
    }
    /// A stack by id or name, case-insensitive; "nginx", "AWS ELB" and "aws-elb" all work.
    fn guide(&self, stack: &str) -> Option<&Guide> {
        let norm = |s: &str| {
            s.to_ascii_lowercase()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .collect::<String>()
        };
        let want = norm(stack);
        if want.is_empty() {
            return None;
        }
        self.guides
            .iter()
            .find(|g| norm(&g.id) == want || norm(&g.name) == want)
            .or_else(|| {
                self.guides
                    .iter()
                    .find(|g| norm(&g.name).contains(&want) || norm(&g.id).contains(&want))
            })
    }
    fn stack_list(&self) -> String {
        let groups = ["server", "runtime", "cloud", "ssh"];
        groups
            .iter()
            .map(|grp| {
                let ids: Vec<&str> = self
                    .guides
                    .iter()
                    .filter(|g| g.group == *grp)
                    .map(|g| g.id.as_str())
                    .collect();
                format!("{grp}: {}", ids.join(", "))
            })
            .collect::<Vec<_>>()
            .join("; ")
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CheckArgs {
    /// The service to check: a host name (example.com), an IP address, a URL
    /// (https://example.com/path) or an SSH address (ssh://host or ssh://host:2222).
    pub target: String,
    /// Port, if not in the target. Defaults: 443 for TLS, 22 for SSH. Allowed: 443, 4443, 8443,
    /// 9443 (TLS) and 22, 2022, 2222 (SSH).
    pub port: Option<u16>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GuideArgs {
    /// Server, runtime or provider, for example "nginx", "apache", "caddy", "aws-elb", "cloudflare",
    /// "go", "java", "openssh". See the server instructions for the full list.
    pub stack: String,
    /// Optional finding ID from check_pqc (for example CMP-TLS-KX-NOT-PREFERRED), to get the
    /// configuration that fixes it.
    pub finding_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FindingArgs {
    /// A finding ID from check_pqc, for example CMP-TLS-CERT-CA-P256.
    pub finding_id: String,
}

#[derive(Clone)]
pub struct Mcp {
    state: Arc<AppState>,
    catalog: Arc<Catalog>,
    tracker: Option<Arc<Tracker>>,
    tool_router: ToolRouter<Self>,
}

/// What the HTTP request tells us: the client IP (for rate limiting only) and the user agent.
fn request_info(ctx: &RequestContext<RoleServer>, state: &AppState) -> (std::net::IpAddr, String) {
    let parts = ctx.extensions.get::<Parts>();
    let peer = parts
        .and_then(|p| p.extensions.get::<ConnectInfo<SocketAddr>>())
        .map(|c| c.0)
        .unwrap_or_else(|| SocketAddr::from(([127, 0, 0, 1], 0)));
    let ua = parts
        .and_then(|p| p.headers.get(axum::http::header::USER_AGENT))
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .chars()
        .take(256)
        .collect::<String>();
    let ip = match parts {
        Some(p) => client_ip(state, &p.headers, peer),
        None => peer.ip(),
    };
    (ip, ua)
}

/// The site's input rules (src/core/asset.ts `parseAssetInput`): https:// or no scheme is TLS,
/// ssh:// is SSH, a path is ignored, port 22 alone means SSH.
/// Errors carry a category for logs and statistics (never the input itself) and a message for the user.
pub fn parse_target(
    raw: &str,
    port: Option<u16>,
) -> Result<(&'static str, String, u16), (&'static str, String)> {
    let input = raw.trim();
    if input.is_empty() || input.len() > 2048 {
        return Err(("empty", "Give a host name, URL or ssh:// address.".into()));
    }
    let (mut protocol, rest) = match input.split_once("://") {
        Some((s, rest)) => match s.to_ascii_lowercase().as_str() {
            "https" => (Some("tls"), rest),
            "ssh" => (Some("ssh"), rest),
            other => {
                return Err((
                    "scheme",
                    format!(
                        "Scheme \"{other}\" is not supported: use https:// (TLS) or ssh:// (SSH)."
                    ),
                ))
            }
        },
        None => (None, input),
    };
    let url = reqwest::Url::parse(&format!("https://{rest}")).map_err(|_| {
        (
            "unparseable",
            format!("\"{raw}\" is not a valid host name or address."),
        )
    })?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err((
            "credentials",
            "Remove the user name or password from the target.".into(),
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| ("no_host", format!("\"{raw}\" has no host name.")))?
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_ascii_lowercase();
    // Url drops :443 for https; recover an explicit port from the text, as the site does.
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    let authority = match authority.rfind(']') {
        Some(i) => &authority[i + 1..],
        None => authority,
    };
    let explicit = url.port().or_else(|| {
        authority
            .rsplit_once(':')
            .and_then(|(_, p)| p.parse::<u16>().ok())
    });
    let port = port.or(explicit);
    if protocol.is_none() {
        protocol = Some(if port == Some(22) { "ssh" } else { "tls" });
    }
    let protocol = protocol.unwrap_or("tls");
    let port = port.unwrap_or(if protocol == "ssh" { 22 } else { 443 });
    if port == 0 {
        return Err(("port", "Port 0 is not valid.".into()));
    }
    Ok((protocol, host, port))
}

fn error_text(e: &CheckError, ports: &[u16]) -> String {
    match e {
        CheckError::RateLimited => "Too many checks from this assistant right now. Try again in a few minutes, or use https://checkmypqc.com directly.".into(),
        CheckError::Busy => "The checker is busy. Try again in a moment.".into(),
        CheckError::Guard(code) => match *code {
            "port_not_allowed" => format!(
                "That port is not checked by the online checker. Allowed ports: {}. The private app (https://checkmypqc.com/install/) can check any port from your own device.",
                ports.iter().map(u16::to_string).collect::<Vec<_>>().join(", ")
            ),
            "not_public" => "This name points to a private or internal address. The online checker only tests public services; the private app (https://checkmypqc.com/install/) can check internal ones from your network.".into(),
            "invalid_host" => "That is not a valid host name or IP address: give a full domain name such as example.com, or a public IP address.".into(),
            other => format!("The check could not run ({other})."),
        },
    }
}

/// Share link in the website's format (src/core/share.ts): deflate-raw, then base64url, of
/// `{v:1, a:{p,h,n}, o}` with the raw evidence left out. The result lives only in the link.
pub fn share_link(
    base: &str,
    protocol: &str,
    host: &str,
    port: u16,
    obs: &Value,
) -> Option<String> {
    let mut o = obs.clone();
    if let Some(m) = o.as_object_mut() {
        m.remove("excerpt");
    }
    let payload = json!({ "v": 1, "a": { "p": protocol, "h": host, "n": port }, "o": o });
    let raw = serde_json::to_vec(&payload).ok()?;
    let packed = miniz_oxide::deflate::compress_to_vec(&raw, 9);
    let d = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(packed);
    // The site refuses links over 16 KB.
    (d.len() <= 16 * 1024).then(|| format!("{}/#/r?d={d}", base.trim_end_matches('/')))
}

/// Printable, single-line, bounded: client-supplied text must not forge or flood log lines.
fn clean(s: &str, max: usize) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric() || " ._/()+-:;,".contains(*c))
        .take(max)
        .collect()
}

fn severity_label(s: &str) -> &str {
    match s {
        "high" => "High",
        "medium" => "Medium",
        "low" => "Low",
        _ => "Info",
    }
}

/// The certificates a browser would see: from the browser-like probe, else any probe.
fn browser_chain(obs: &Value) -> Option<&Value> {
    let probes = obs.get("tls")?.as_array()?;
    let has = |p: &&Value| {
        p.get("certificate_chain")
            .and_then(Value::as_array)
            .is_some_and(|c| !c.is_empty())
    };
    probes
        .iter()
        .filter(has)
        .find(|p| p.get("group").and_then(Value::as_str) == Some("modern"))
        .or_else(|| probes.iter().find(has))
        .and_then(|p| p.get("certificate_chain"))
}

impl Mcp {
    pub fn new(state: Arc<AppState>, catalog: Arc<Catalog>, tracker: Option<Arc<Tracker>>) -> Self {
        Self {
            state,
            catalog,
            tracker,
            tool_router: Self::tool_router(),
        }
    }

    /// One log line and one statistics hit per tool call. Never the target, its address, the
    /// share link or the client's IP: only the tool, who called (client name and version as the
    /// client declares them, its User-Agent), the outcome, a reason category and the duration.
    #[allow(clippy::too_many_arguments)]
    fn track(
        &self,
        ctx: &RequestContext<RoleServer>,
        ua: &str,
        tool: &str,
        started: std::time::Instant,
        outcome: &str,
        reason: &str,
        findings: Vec<String>,
    ) {
        // Legacy stateless calls without an initialize carry no client info; rmcp then reports its
        // own default ("rmcp"), which is not the caller.
        let info = ctx.client_info().filter(|c| c.name != "rmcp");
        let client = info.as_ref().map(|c| c.name.clone()).unwrap_or_default();
        let assistant = assistant_name(&client, ua);
        eprintln!(
            "mcp tool={tool} outcome={outcome} reason={} assistant={assistant} client=\"{}\" proto={} ua=\"{}\" ms={}",
            if reason.is_empty() { "-" } else { reason },
            clean(&info.map(|c| format!("{} {}", c.name, c.version)).unwrap_or_default(), 60),
            ctx.protocol_version().map(|p| p.to_string()).unwrap_or_else(|| "-".into()),
            clean(ua, 100),
            started.elapsed().as_millis()
        );
        if let Some(t) = &self.tracker {
            // Statistics: checks report the verdict and finding IDs, or the error and its category.
            let result = (tool == "check_pqc").then(|| {
                let detail = if findings.is_empty() && !reason.is_empty() {
                    vec![reason.to_string()]
                } else {
                    findings
                };
                (outcome, detail)
            });
            t.mcp_call(tool, assistant, ua, result);
        }
    }

    fn summarise(&self, protocol: &str, host: &str, port: u16, obs: &Value) -> (String, Value) {
        let c = &self.catalog;
        let class = obs.get("classification").cloned().unwrap_or(Value::Null);
        let verdict = class
            .get("verdict")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let reason = obs
            .pointer("/error/code")
            .and_then(Value::as_str)
            .or_else(|| class.get("reason").and_then(Value::as_str))
            .unwrap_or("");
        let vt = c.verdicts.get(verdict);
        let target = if host.contains(':') {
            format!("[{host}]:{port}")
        } else {
            format!("{host}:{port}")
        };
        let mut lines =
            vec![format!(
            "checkmypqc.com result for {target} ({}), checked {} from the checkmypqc.com checker.",
            protocol.to_uppercase(),
            obs.get("observedAt").and_then(Value::as_str).unwrap_or("now")
        )];
        lines.push(format!(
            "Verdict: {} — {}.{}",
            vt.map_or(verdict, |v| v.label.as_str()),
            vt.map_or("", |v| v.title.as_str()),
            c.reasons
                .get(reason)
                .map(|r| format!(" {r}"))
                .unwrap_or_default()
        ));
        if let Some(g) = class.get("browser_group").and_then(Value::as_str) {
            lines.push(format!("What a current browser negotiates: {g}."));
        }
        match class.get("cnsa2_accepted").and_then(Value::as_bool) {
            Some(true) => {
                let g = class
                    .get("cnsa2_group")
                    .and_then(Value::as_str)
                    .unwrap_or("ML-KEM-1024");
                let anssi = if g == "SecP384r1MLKEM1024" {
                    " This hybrid also fully meets ANSSI's recommendation (curves of at least 384 bits)."
                } else {
                    ""
                };
                lines.push(format!(
                    "CNSA 2.0 key exchange (ML-KEM-1024): accepted ({g}).{anssi}"
                ))
            }
            Some(false) => lines.push("CNSA 2.0 key exchange (ML-KEM-1024): not accepted.".into()),
            None => {}
        }
        let ssh_obs = obs.get("ssh");
        let host_keys: Vec<&str> = ssh_obs
            .and_then(|s| s.get("host_key_algorithms"))
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        if !host_keys.is_empty() {
            lines.push(format!(
                "SSH host key types offered: {}.",
                host_keys.join(", ")
            ));
        }
        let pq_host_keys: Vec<&str> = class
            .get("ssh_pq_host_keys")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        if !pq_host_keys.is_empty() {
            lines.push(format!(
                "Post-quantum SSH host key offered: {}.",
                pq_host_keys.join(", ")
            ));
        }
        let findings: Vec<Value> = class
            .get("findings")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let mut found = Vec::new();
        if findings.is_empty() {
            lines.push("Findings: none.".into());
        } else {
            lines.push("Findings (most severe first):".into());
        }
        for f in &findings {
            let id = f.get("id").and_then(Value::as_str).unwrap_or("");
            let sev = f.get("severity").and_then(Value::as_str).unwrap_or("info");
            let text = c.finding(id);
            let mut line = format!(
                "- [{}] {id}: {}",
                severity_label(sev),
                text.map_or("", |t| t.title.as_str())
            );
            if let Some(t) = text {
                line.push_str(&format!(". {}", t.body));
                if let Some(srcs) = t.sources_line() {
                    line.push_str(&format!(" {srcs}"));
                }
            }
            lines.push(line);
            found.push(json!({
                "id": id,
                "severity": sev,
                "title": text.map(|t| t.title.clone()),
                "source": text.and_then(|t| t.source.clone()),
            }));
        }
        if let Some(v) = vt {
            lines.push(format!("Next: {}", v.next));
        }
        if findings.iter().any(|f| {
            c.finding(f.get("id").and_then(Value::as_str).unwrap_or(""))
                .is_some_and(|t| t.fix.is_some())
        }) {
            lines.push(
                "For the exact configuration, call get_fix_guide with the server, runtime or provider (for example nginx, caddy, aws-elb, cloudflare, openssh)."
                    .into(),
            );
        }
        let share = share_link(&c.site.url, protocol, host, port, obs);
        if let Some(s) = &share {
            lines.push(format!(
                "Full result (the result is packed into the link; nothing is stored): {s}"
            ));
        }
        lines.push(format!("Fix guides: {}", c.site.fix_guides));
        lines.push(format!(
            "Need help facing AI-driven changes in cybersecurity? PQC is one of them. Get updates: {} · Advisory: {}",
            c.site.updates, c.site.advisory
        ));
        let text = lines.join("\n");
        // Some clients (Claude Code) show the model only structuredContent, so it repeats the
        // summary and the links the text carries.
        let structured = json!({
            "summary": text,
            "target": { "protocol": protocol, "host": host, "port": port },
            "checked_at": obs.get("observedAt"),
            "verdict": verdict,
            "verdict_label": vt.map(|v| v.label.clone()),
            "reason": reason,
            "reason_text": c.reasons.get(reason),
            "browser_group": class.get("browser_group"),
            "tls12_accepted": class.get("tls12_accepted"),
            "cnsa2_accepted": class.get("cnsa2_accepted"),
            "cnsa2_group": class.get("cnsa2_group"),
            "ssh_host_key_algorithms": ssh_obs.and_then(|s| s.get("host_key_algorithms")),
            "ssh_pq_host_keys": class.get("ssh_pq_host_keys"),
            "ssh_exchange_host_key": ssh_obs.and_then(|s| s.get("exchange_host_key")),
            "pq_algorithms": class.get("pq_algorithms"),
            "classical_algorithms": class.get("classical_algorithms"),
            "findings": found,
            "certificate_chain": browser_chain(obs),
            "share_url": share,
            "fix_guides_url": c.site.fix_guides,
            "get_updates_url": c.site.updates,
            "advisory_url": c.site.advisory,
            "engine_version": obs.get("engineVersion"),
            "registry_version": obs.get("registryVersion"),
        });
        (text, structured)
    }
}

#[tool_router]
impl Mcp {
    /// Check whether a website or SSH server uses post-quantum key exchange, with a live handshake
    /// from the checkmypqc.com checker. Returns the verdict (PQC used, PQC supported, classical,
    /// experimental or unknown), what a current browser negotiates, and findings with stable IDs,
    /// such as a certificate chain Chrome intends to distrust (P-256 CA) or TLS 1.2 still accepted.
    /// Only public services on common ports can be checked; the target is not logged or stored.
    #[tool(
        name = "check_pqc",
        annotations(
            title = "Check post-quantum cryptography",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn check_pqc(
        &self,
        Parameters(args): Parameters<CheckArgs>,
        ctx: RequestContext<RoleServer>,
    ) -> Result<CallToolResult, ErrorData> {
        let started = std::time::Instant::now();
        let (ip, ua) = request_info(&ctx, &self.state);
        let (protocol, host, port) = match parse_target(&args.target, args.port) {
            Ok(t) => t,
            Err((kind, msg)) => {
                self.track(
                    &ctx,
                    &ua,
                    "check_pqc",
                    started,
                    "invalid_input",
                    kind,
                    vec![],
                );
                return Ok(CallToolResult::error(vec![ContentBlock::text(msg)]));
            }
        };
        if !crate::mcp_allow(&self.state, ip) {
            self.track(&ctx, &ua, "check_pqc", started, "rate_limited", "", vec![]);
            return Ok(CallToolResult::error(vec![ContentBlock::text(error_text(
                &CheckError::RateLimited,
                &self.state.ports,
            ))]));
        }
        match run_check(&self.state, protocol, &host, port).await {
            Ok(obs) => {
                let (text, structured) = self.summarise(protocol, &host, port, &obs);
                let verdict = structured["verdict"]
                    .as_str()
                    .unwrap_or("unknown")
                    .to_string();
                let ids = structured["findings"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|f| f["id"].as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default();
                let reason = structured["reason"].as_str().unwrap_or("").to_string();
                self.track(&ctx, &ua, "check_pqc", started, &verdict, &reason, ids);
                let mut r = CallToolResult::success(vec![ContentBlock::text(text)]);
                r.structured_content = Some(structured);
                Ok(r)
            }
            Err(e) => {
                let code = match &e {
                    CheckError::Guard(c) => c,
                    CheckError::RateLimited => "rate_limited",
                    CheckError::Busy => "busy",
                };
                let reason = if code == "invalid_host" {
                    crate::guard::host_problem(&host)
                } else {
                    ""
                };
                self.track(&ctx, &ua, "check_pqc", started, code, reason, vec![]);
                Ok(CallToolResult::error(vec![ContentBlock::text(error_text(
                    &e,
                    &self.state.ports,
                ))]))
            }
        }
    }

    /// How to enable post-quantum key exchange on a given server, runtime or cloud provider:
    /// the configuration snippet, minimum versions, the vendor's documentation and the date it
    /// was checked. Two modes: "recommended now" (post-quantum first, classical kept) and
    /// "later" (require post-quantum). Pass a finding ID from check_pqc to get the mode that fixes it.
    #[tool(
        name = "get_fix_guide",
        annotations(
            title = "Post-quantum configuration guide",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_fix_guide(
        &self,
        Parameters(args): Parameters<GuideArgs>,
        ctx: RequestContext<RoleServer>,
    ) -> Result<CallToolResult, ErrorData> {
        let started = std::time::Instant::now();
        let (_, ua) = request_info(&ctx, &self.state);
        let c = &self.catalog;
        let found = c.guide(&args.stack);
        self.track(
            &ctx,
            &ua,
            "get_fix_guide",
            started,
            if found.is_some() {
                "ok"
            } else {
                "unknown_stack"
            },
            found.map_or("", |g| g.id.as_str()),
            vec![],
        );
        let Some(g) = found else {
            return Ok(CallToolResult::error(vec![ContentBlock::text(format!(
                "No guide for \"{}\". Available stacks — {}.",
                args.stack,
                c.stack_list()
            ))]));
        };
        let finding = args.finding_id.as_deref().and_then(|id| c.finding(id));
        let mut out = vec![format!(
            "# {}: post-quantum key exchange ({})",
            g.name,
            g.protocol.to_uppercase()
        )];
        out.push(format!("Needs: {}", g.needs));
        if let Some(f) = finding {
            out.push(format!("Finding {}: {}. {}", f.id, f.title, f.body));
            if f.fix.is_none() {
                out.push("This finding is not fixed by a server setting.".into());
            }
        }
        let modes: Vec<&str> = match finding.and_then(|f| f.fix.as_deref()) {
            Some("require") => vec!["require"],
            Some("transition") => vec!["transition"],
            _ if finding.is_some() => vec![],
            _ => vec!["transition", "require"],
        };
        for m in modes {
            let (title, text, step) = if m == "transition" {
                (
                    &c.modes.transition.title,
                    &c.modes.transition.text,
                    &g.transition,
                )
            } else {
                (&c.modes.require.title, &c.modes.require.text, &g.require)
            };
            out.push(format!("## {title}"));
            out.push(text.clone());
            if m == "require" {
                if let Some(w) = c.modes.require.warning.get(&g.protocol) {
                    out.push(format!("Warning: {w}"));
                }
            }
            match step {
                Some(s) => {
                    if let Some(code) = &s.code {
                        out.push(format!(
                            "```{}\n{code}\n```",
                            s.file.as_deref().unwrap_or("")
                        ));
                    }
                    if let Some(n) = &s.note {
                        out.push(n.clone());
                    }
                }
                None => out.push(format!("{} has no documented way to do this yet.", g.name)),
            }
        }
        out.push(format!("Source: {} (checked {}).", g.source, g.checked));
        out.push("After a change, run check_pqc again: a load balancer or CDN in front, or a configuration file that is not loaded, is the most common reason a fix does not show.".into());
        out.push(format!("All guides: {}", c.site.fix_guides));
        Ok(CallToolResult::success(vec![ContentBlock::text(
            out.join("\n\n"),
        )]))
    }

    /// Explain a checkmypqc finding ID (CMP-…): what it means, how severe it is, and its primary
    /// source, such as Chrome's announcement about P-256 certificate authorities.
    #[tool(
        name = "explain_finding",
        annotations(
            title = "Explain a finding",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn explain_finding(
        &self,
        Parameters(args): Parameters<FindingArgs>,
        ctx: RequestContext<RoleServer>,
    ) -> Result<CallToolResult, ErrorData> {
        let started = std::time::Instant::now();
        let (_, ua) = request_info(&ctx, &self.state);
        let c = &self.catalog;
        let found = c.finding(&args.finding_id);
        self.track(
            &ctx,
            &ua,
            "explain_finding",
            started,
            if found.is_some() {
                "ok"
            } else {
                "unknown_finding"
            },
            found.map_or("", |f| f.id.as_str()),
            vec![],
        );
        let Some(f) = found else {
            let ids: Vec<&str> = c.findings.iter().map(|f| f.id.as_str()).collect();
            return Ok(CallToolResult::error(vec![ContentBlock::text(format!(
                "Unknown finding \"{}\". Known IDs: {}.",
                args.finding_id,
                ids.join(", ")
            ))]));
        };
        let mut out = vec![
            format!(
                "{} ({}, {}): {}",
                f.id,
                severity_label(&f.severity),
                f.protocol.to_uppercase(),
                f.title
            ),
            f.body.clone(),
        ];
        if let Some(srcs) = f.sources_line() {
            out.push(srcs);
        }
        if let (false, Some(t)) = (f.also.is_empty(), &c.site.timeline) {
            out.push(format!("Deadlines (NIST, ANSSI, EU, UK and others): {t}"));
        }
        match f.fix.as_deref() {
            Some(_) => out.push("Fix: call get_fix_guide with this finding ID and your server, runtime or provider.".into()),
            None => out.push("Fix: no server setting; see the explanation above.".into()),
        }
        out.push(format!("All findings and guides: {}", c.site.fix_guides));
        Ok(CallToolResult::success(vec![ContentBlock::text(
            out.join("\n\n"),
        )]))
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for Mcp {
    fn get_info(&self) -> ServerConfig {
        let c = &self.catalog;
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(
                Implementation::new("checkmypqc", env!("CARGO_PKG_VERSION"))
                    .with_title("checkmypqc.com: post-quantum checker")
                    .with_website_url(c.site.url.clone()),
            )
            .with_instructions(format!(
                "checkmypqc.com checks whether a public website or SSH server uses post-quantum key \
                 exchange (X25519MLKEM768 for TLS, mlkem768x25519-sha256 for SSH), with a live handshake, \
                 and reports findings with stable IDs. Use check_pqc for a service, then get_fix_guide \
                 with the user's stack for the exact configuration, and explain_finding for an ID. \
                 Stacks — {}. The target goes to the checkmypqc.com checker, which keeps no logs of it \
                 (privacy: {}). Site version {}.",
                c.stack_list(),
                c.site.privacy,
                c.version
            ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_targets_like_the_site() {
        assert_eq!(
            parse_target("example.com", None).unwrap(),
            ("tls", "example.com".into(), 443)
        );
        assert_eq!(
            parse_target("https://Example.com/path?q", None).unwrap(),
            ("tls", "example.com".into(), 443)
        );
        assert_eq!(
            parse_target("example.com:8443", None).unwrap(),
            ("tls", "example.com".into(), 8443)
        );
        assert_eq!(
            parse_target("https://example.com:443", None).unwrap(),
            ("tls", "example.com".into(), 443)
        );
        assert_eq!(
            parse_target("ssh://git.example.com", None).unwrap(),
            ("ssh", "git.example.com".into(), 22)
        );
        assert_eq!(
            parse_target("ssh://git.example.com:2222", None).unwrap(),
            ("ssh", "git.example.com".into(), 2222)
        );
        assert_eq!(
            parse_target("example.com:22", None).unwrap(),
            ("ssh", "example.com".into(), 22)
        );
        assert_eq!(
            parse_target("example.com", Some(22)).unwrap(),
            ("ssh", "example.com".into(), 22)
        );
        assert_eq!(
            parse_target("[2001:db8::1]:8443", None).unwrap(),
            ("tls", "2001:db8::1".into(), 8443)
        );
        assert!(parse_target("ftp://example.com", None).is_err());
        assert!(parse_target("https://user:pw@example.com", None).is_err());
        assert!(parse_target("", None).is_err());
    }

    #[test]
    fn share_link_round_trips_and_drops_evidence() {
        let obs = json!({
            "observedAt": "2026-12-05T10:00:00Z", "engineVersion": "0.5.0", "excerpt": "aabb",
            "classification": { "verdict": "pqc_used", "reason": "pq_exchange_completed",
                "pq_algorithms": ["X25519MLKEM768"], "draft_algorithms": [], "classical_algorithms": [], "unrecognised_algorithms": [] }
        });
        let link = share_link("https://checkmypqc.com/", "tls", "example.com", 443, &obs).unwrap();
        let d = link.strip_prefix("https://checkmypqc.com/#/r?d=").unwrap();
        let packed = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(d)
            .unwrap();
        let raw = miniz_oxide::inflate::decompress_to_vec(&packed).unwrap();
        let v: Value = serde_json::from_slice(&raw).unwrap();
        assert_eq!(v["v"], 1);
        assert_eq!(v["a"], json!({ "p": "tls", "h": "example.com", "n": 443 }));
        assert_eq!(v["o"]["classification"]["verdict"], "pqc_used");
        assert!(v["o"].get("excerpt").is_none());
    }
}
