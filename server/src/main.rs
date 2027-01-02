//! checkmypqc.com check server.
//!
//! Serves the static website and one endpoint, `POST /api/check`, which runs the same Rust
//! engine as the private app. Privacy rules:
//! - target names, addresses and results are never logged or stored (MCP calls log the tool, the
//!   client and the outcome category only, see `mcp`);
//! - client IPs are held in memory only for rate limiting, for at most one window;
//! - only public addresses on an allowlist of ports can be checked (see `guard`).
#![forbid(unsafe_code)]

mod check;
mod guard;
mod matomo;
mod mcp;

use axum::extract::{ConnectInfo, Request, State};
use axum::handler::HandlerWithoutStateExt;
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use guard::{GuardError, Protocol};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::services::ServeDir;
use tower_http::set_header::SetResponseHeaderLayer;

const WINDOW: Duration = Duration::from_secs(600);

pub(crate) struct AppState {
    pub(crate) ports: Vec<u16>,
    ip_header: Option<HeaderName>,
    limit: u32,
    hits: Mutex<HashMap<IpAddr, (Instant, u32)>>,
    slots: Semaphore,
    /// MCP calls: per client IP, per AI provider range, and in total, per `WINDOW`.
    mcp_hits: Mutex<HashMap<String, (Instant, u32)>>,
    mcp_limit: u32,
    mcp_provider_limit: u32,
    mcp_global_limit: u32,
}

/// Why a check could not run. `Guard` carries the guard's error code (`invalid_host`, …).
pub(crate) enum CheckError {
    RateLimited,
    Busy,
    Guard(&'static str),
}

#[derive(Deserialize)]
struct CheckRequest {
    protocol: String,
    host: String,
    port: u16,
}

fn err(status: StatusCode, code: &str) -> Response {
    (status, Json(json!({ "error": code }))).into_response()
}

/// Client IP for rate limiting. Proxies append to X-Forwarded-For, so the leftmost entries
/// are client-controlled: take the rightmost *public* address, skipping internal proxy hops.
pub(crate) fn client_ip(state: &AppState, headers: &HeaderMap, peer: SocketAddr) -> IpAddr {
    state
        .ip_header
        .as_ref()
        .and_then(|h| headers.get(h))
        .and_then(|v| v.to_str().ok())
        .and_then(|v| {
            v.split(',')
                .rev()
                .filter_map(|s| s.trim().parse::<IpAddr>().ok())
                .find(|ip| guard::is_public(*ip))
        })
        .unwrap_or(peer.ip())
}

fn allow(state: &AppState, ip: IpAddr) -> bool {
    let mut hits = state.hits.lock().expect("lock");
    let now = Instant::now();
    if hits.len() > 100_000 {
        hits.retain(|_, (t, _)| now.duration_since(*t) < WINDOW);
    }
    let e = hits.entry(ip).or_insert((now, 0));
    if now.duration_since(e.0) >= WINDOW {
        *e = (now, 0);
    }
    e.1 += 1;
    e.1 <= state.limit
}

/// Anthropic's published outbound ranges for MCP tool calls (platform.claude.com/docs/en/api/ip-addresses):
/// every claude.ai user arrives from them, so they share one larger bucket instead of a per-IP one.
fn provider_of(ip: IpAddr) -> Option<&'static str> {
    let IpAddr::V4(v4) = ip else { return None };
    let n = u32::from(v4);
    let within = |base: [u8; 4], bits: u32| {
        (n ^ u32::from(std::net::Ipv4Addr::from(base))) >> (32 - bits) == 0
    };
    (within([160, 79, 104, 0], 21) || within([153, 61, 208, 0], 20)).then_some("anthropic")
}

/// Rate limit for MCP checks: a global budget, then a per-provider or per-IP one.
pub(crate) fn mcp_allow(state: &AppState, ip: IpAddr) -> bool {
    let mut hits = state.mcp_hits.lock().expect("lock");
    let now = Instant::now();
    if hits.len() > 100_000 {
        hits.retain(|_, (t, _)| now.duration_since(*t) < WINDOW);
    }
    let mut hit = |key: String, limit: u32| {
        let e = hits.entry(key).or_insert((now, 0));
        if now.duration_since(e.0) >= WINDOW {
            *e = (now, 0);
        }
        e.1 += 1;
        e.1 <= limit
    };
    let (key, limit) = match provider_of(ip) {
        Some(p) => (format!("provider:{p}"), state.mcp_provider_limit),
        None => (format!("ip:{ip}"), state.mcp_limit),
    };
    hit("global".into(), state.mcp_global_limit) && hit(key, limit)
}

/// Validate, resolve and run one check: shared by `POST /api/check` and the MCP `check_pqc` tool.
/// Rate limiting is the caller's job, since the two endpoints have different budgets.
pub(crate) async fn run_check(
    state: &AppState,
    protocol: &str,
    host: &str,
    port: u16,
) -> Result<serde_json::Value, CheckError> {
    let protocol = match protocol {
        "tls" => Protocol::Tls,
        "ssh" => Protocol::Ssh,
        _ => return Err(CheckError::Guard("invalid_protocol")),
    };
    let host = host
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();
    guard::validate_host(&host).map_err(|e| CheckError::Guard(e.code()))?;
    if !state.ports.contains(&port) {
        return Err(CheckError::Guard(GuardError::PortNotAllowed.code()));
    }
    let Ok(_slot) = state.slots.try_acquire() else {
        return Err(CheckError::Busy);
    };
    let addr = match guard::resolve_public(&host, port).await {
        Ok(a) => a,
        // DNS failure is a normal check result, not a request error.
        Err(GuardError::Dns) => {
            return Ok(json!({
                "observedAt": check::now_utc(), "method": "remote",
                "engineVersion": pqc_engine::ENGINE_VERSION,
                "registryVersion": pqc_engine::registry::registry().version,
                "probeProfile": "none",
                "classification": { "verdict": "unknown", "reason": "dns", "pq_algorithms": [], "draft_algorithms": [], "classical_algorithms": [], "unrecognised_algorithms": [] },
                "error": { "code": "dns" }
            }))
        }
        Err(e) => return Err(CheckError::Guard(e.code())),
    };
    let sni =
        (protocol == Protocol::Tls && host.parse::<IpAddr>().is_err()).then_some(host.as_str());
    Ok(check::run(protocol, addr, sni).await)
}

async fn check_handler(
    State(state): State<Arc<AppState>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<CheckRequest>,
) -> Response {
    if !allow(&state, client_ip(&state, &headers, peer)) {
        return err(StatusCode::TOO_MANY_REQUESTS, "rate_limited");
    }
    match run_check(&state, &req.protocol, &req.host, req.port).await {
        Ok(v) => {
            let mut resp = Json(v).into_response();
            resp.headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            resp
        }
        Err(CheckError::Busy) => err(StatusCode::SERVICE_UNAVAILABLE, "busy"),
        Err(CheckError::RateLimited) => err(StatusCode::TOO_MANY_REQUESTS, "rate_limited"),
        Err(CheckError::Guard(code)) => err(StatusCode::BAD_REQUEST, code),
    }
}

/// Routes that exist only in the browser: the watchlist, local data, saved services and shared results
/// (their data stays in the URL fragment). With or without a language prefix and trailing slash.
fn is_app_route(path: &str) -> bool {
    let p = path.trim_end_matches('/');
    let p = ["/fr", "/de", "/es", "/it", "/nl"]
        .iter()
        .find_map(|l| {
            p.strip_prefix(l)
                .filter(|rest| rest.is_empty() || rest.starts_with('/'))
        })
        .unwrap_or(p);
    matches!(p, "" | "/watchlist" | "/data" | "/r") || p.starts_with("/asset/")
}

/// The website's app shell (the prerendered home page) for paths with no file.
async fn app_shell(site_dir: &str, path: &str) -> Response {
    let status = if is_app_route(path) {
        StatusCode::OK
    } else {
        StatusCode::NOT_FOUND
    };
    match tokio::fs::read(format!("{site_dir}/index.html")).await {
        Ok(body) => (
            status,
            [(header::CONTENT_TYPE, "text/html; charset=utf-8")],
            body,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Matomo AI chatbot tracking: report page requests from known AI assistants (never the API or MCP).
async fn ai_fetch(
    State(tracker): State<Option<Arc<matomo::Tracker>>>,
    req: Request,
    next: Next,
) -> Response {
    let seen = tracker.as_ref().and_then(|_| {
        let path = req.uri().path();
        let skip = ["/api/", "/mcp", "/assets/", "/healthz", "/.well-known/"];
        let ua = req.headers().get(header::USER_AGENT)?.to_str().ok()?;
        (req.method() == axum::http::Method::GET
            && !skip.iter().any(|p| path.starts_with(p))
            && matomo::is_ai_agent(ua))
        .then(|| (path.to_string(), ua.chars().take(256).collect::<String>()))
    });
    let resp = next.run(req).await;
    if let (Some(t), Some((path, ua))) = (&tracker, seen) {
        t.chatbot_fetch(&path, &ua, resp.status().as_u16());
    }
    resp
}

fn env<T: std::str::FromStr>(k: &str, d: T) -> T {
    std::env::var(k)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(d)
}

#[tokio::main]
async fn main() {
    let ports = std::env::var("ALLOWED_PORTS")
        .ok()
        .map(|v| v.split(',').filter_map(|p| p.trim().parse().ok()).collect())
        .unwrap_or_else(|| guard::DEFAULT_PORTS.to_vec());
    let state = Arc::new(AppState {
        ports,
        ip_header: std::env::var("CLIENT_IP_HEADER")
            .ok()
            .and_then(|h| HeaderName::try_from(h.to_ascii_lowercase()).ok()),
        limit: env("RATE_LIMIT", 30u32),
        hits: Mutex::new(HashMap::new()),
        slots: Semaphore::new(env("MAX_CONCURRENT", 32usize)),
        mcp_hits: Mutex::new(HashMap::new()),
        mcp_limit: env("MCP_RATE_LIMIT", 30u32),
        mcp_provider_limit: env("MCP_PROVIDER_LIMIT", 600u32),
        mcp_global_limit: env("MCP_GLOBAL_LIMIT", 2000u32),
    });
    let site_dir: String = env("SITE_DIR", "dist/site".to_string());
    // Every public page is a prerendered file; browser-only routes get the app shell (200), anything else
    // the shell with a real 404 so search engines do not index it (the app shows "page not found").
    let shell_dir = site_dir.clone();
    let shell = (move |uri: axum::http::Uri| {
        let dir = shell_dir.clone();
        async move { app_shell(&dir, uri.path()).await }
    })
    .into_service();
    let static_files = ServeDir::new(&site_dir).fallback(shell);

    let site_url: String = env("SITE_URL", "https://checkmypqc.com".to_string());
    let tracker = matomo::Tracker::from_env(&site_url).map(Arc::new);

    let api = Router::new()
        .route("/api/check", post(check_handler))
        .layer(RequestBodyLimitLayer::new(1024))
        .with_state(state.clone());

    // MCP: stateless Streamable HTTP with JSON responses; tools read the catalog the site build wrote.
    let mcp_routes = match mcp::Catalog::load(&site_dir) {
        Some(catalog) => {
            let catalog = Arc::new(catalog);
            let hosts: Vec<String> = env(
                "MCP_ALLOWED_HOSTS",
                "checkmypqc.com,localhost,127.0.0.1".to_string(),
            )
            .split(',')
            .map(|h| h.trim().to_string())
            .filter(|h| !h.is_empty())
            .collect();
            let origins: Vec<String> = env(
                "MCP_ALLOWED_ORIGINS",
                "https://checkmypqc.com,http://localhost:*,http://127.0.0.1:*".to_string(),
            )
            .split(',')
            .map(|h| h.trim().to_string())
            .filter(|h| !h.is_empty())
            .collect();
            let config = StreamableHttpServerConfig::default()
                .with_legacy_session_mode(false)
                .with_json_response(true)
                .with_sse_keep_alive(None)
                .with_allowed_hosts(hosts)
                .with_allowed_origins(origins)
                .with_max_request_body_bytes(64 * 1024);
            let (st, tr) = (state.clone(), tracker.clone());
            let service = StreamableHttpService::new(
                move || Ok(mcp::Mcp::new(st.clone(), catalog.clone(), tr.clone())),
                Arc::new(LocalSessionManager::default()),
                config,
            );
            Router::new()
                .route_service("/mcp", service)
                .layer(RequestBodyLimitLayer::new(64 * 1024))
        }
        None => {
            eprintln!("no {site_dir}/mcp/catalog.json: /mcp disabled");
            Router::new()
        }
    };

    // MCP Registry domain proof (HTTP method): the public key line, from the environment.
    let registry_auth = std::env::var("MCP_REGISTRY_AUTH")
        .ok()
        .filter(|s| !s.is_empty());
    let well_known = Router::new().route(
        "/.well-known/mcp-registry-auth",
        get(move || {
            let v = registry_auth.clone();
            async move {
                match v {
                    Some(v) => {
                        ([(header::CONTENT_TYPE, "text/plain; charset=utf-8")], v).into_response()
                    }
                    None => StatusCode::NOT_FOUND.into_response(),
                }
            }
        }),
    );

    // CSP: SITE_CSP env, else the policy the site build wrote to csp.txt, else strict self-only.
    let default_csp = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
    let csp = std::env::var("SITE_CSP")
        .ok()
        .or_else(|| std::fs::read_to_string(format!("{site_dir}/csp.txt")).ok())
        .map(|c| c.trim().to_string())
        .unwrap_or_else(|| default_csp.to_string());
    let csp: &'static str = Box::leak(csp.into_boxed_str());
    // Pages that moved: old address → new one, in every locale (301 keeps search rankings).
    let mut moved = Router::new();
    for (from, to) in [
        ("/learn/migration/", "/learn/timeline/"),
        ("/learn/migration", "/learn/timeline/"),
        ("/llms/migration.md", "/llms/timeline.md"),
    ] {
        for lang in ["", "/fr", "/de", "/es", "/it", "/nl"] {
            let target = format!("{lang}{to}");
            moved = moved.route(
                &format!("{lang}{from}"),
                get(move || async move { Redirect::permanent(&target) }),
            );
        }
    }
    let app = Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(moved)
        .merge(api)
        .merge(mcp_routes)
        .merge(well_known)
        .fallback_service(static_files)
        .layer(middleware::from_fn_with_state(tracker, ai_fetch))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::REFERRER_POLICY,
            HeaderValue::from_static("no-referrer"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_str(csp).expect("valid CSP"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=31536000; includeSubDomains"),
        ));

    let port: u16 = env("PORT", 8787);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port))
        .await
        .expect("bind");
    // Only the listening port is logged; requests and targets never are.
    eprintln!("checkmypqc server listening on :{port}, serving {site_dir}");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await
    .expect("server");
}

#[cfg(test)]
mod tests {
    #[test]
    fn app_routes_get_the_shell_and_unknown_paths_a_404() {
        for p in [
            "/watchlist",
            "/watchlist/",
            "/fr/watchlist/",
            "/data/",
            "/asset/3f2a",
            "/nl/asset/3f2a/",
            "/r",
            "/fr/",
        ] {
            assert!(super::is_app_route(p), "{p}");
        }
        for p in [
            "/nope/",
            "/french/watchlist",
            "/frwatchlist",
            "/fix/unknown-stack/",
            "/wp-login.php",
        ] {
            assert!(!super::is_app_route(p), "{p}");
        }
    }

    use super::*;

    #[test]
    fn anthropic_ranges_share_one_bucket() {
        for ip in [
            "160.79.104.1",
            "160.79.111.254",
            "153.61.208.0",
            "153.61.223.255",
        ] {
            assert_eq!(provider_of(ip.parse().unwrap()), Some("anthropic"), "{ip}");
        }
        for ip in ["160.79.112.1", "153.61.224.1", "8.8.8.8", "2001:db8::1"] {
            assert_eq!(provider_of(ip.parse().unwrap()), None, "{ip}");
        }
    }

    #[test]
    fn mcp_limits_per_ip_and_globally() {
        let state = AppState {
            ports: vec![443],
            ip_header: None,
            limit: 30,
            hits: Mutex::new(HashMap::new()),
            slots: Semaphore::new(1),
            mcp_hits: Mutex::new(HashMap::new()),
            mcp_limit: 2,
            mcp_provider_limit: 3,
            mcp_global_limit: 6,
        };
        let a: IpAddr = "8.8.8.8".parse().unwrap();
        let claude: IpAddr = "160.79.104.9".parse().unwrap();
        assert!(mcp_allow(&state, a) && mcp_allow(&state, a));
        assert!(!mcp_allow(&state, a), "third call from one IP is refused");
        assert!(
            mcp_allow(&state, claude) && mcp_allow(&state, claude) && mcp_allow(&state, claude)
        );
        assert!(
            !mcp_allow(&state, claude),
            "the provider bucket is shared and larger"
        );
        // 7 calls counted so far: the global budget (6) is spent.
        assert!(!mcp_allow(&state, "9.9.9.9".parse().unwrap()));
    }
}
