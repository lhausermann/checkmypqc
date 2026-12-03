//! checkmypqc.com check server.
//!
//! Serves the static website and one endpoint, `POST /api/check`, which runs the same Rust
//! engine as the private app. Privacy rules:
//! - target names, addresses and results are never logged or stored;
//! - client IPs are held in memory only for rate limiting, for at most one window;
//! - only public addresses on an allowlist of ports can be checked (see `guard`).
#![forbid(unsafe_code)]

mod check;
mod guard;

use axum::extract::{ConnectInfo, State};
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use guard::{GuardError, Protocol};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::set_header::SetResponseHeaderLayer;

const WINDOW: Duration = Duration::from_secs(600);

struct AppState {
    ports: Vec<u16>,
    ip_header: Option<HeaderName>,
    limit: u32,
    hits: Mutex<HashMap<IpAddr, (Instant, u32)>>,
    slots: Semaphore,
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
fn client_ip(state: &AppState, headers: &HeaderMap, peer: SocketAddr) -> IpAddr {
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

async fn check_handler(
    State(state): State<Arc<AppState>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<CheckRequest>,
) -> Response {
    if !allow(&state, client_ip(&state, &headers, peer)) {
        return err(StatusCode::TOO_MANY_REQUESTS, "rate_limited");
    }
    let protocol = match req.protocol.as_str() {
        "tls" => Protocol::Tls,
        "ssh" => Protocol::Ssh,
        _ => return err(StatusCode::BAD_REQUEST, "invalid_protocol"),
    };
    let host = req
        .host
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();
    if let Err(e) = guard::validate_host(&host) {
        return err(StatusCode::BAD_REQUEST, e.code());
    }
    if !state.ports.contains(&req.port) {
        return err(StatusCode::BAD_REQUEST, GuardError::PortNotAllowed.code());
    }
    let Ok(_slot) = state.slots.try_acquire() else {
        return err(StatusCode::SERVICE_UNAVAILABLE, "busy");
    };
    let addr = match guard::resolve_public(&host, req.port).await {
        Ok(a) => a,
        // DNS failure is a normal check result, not a request error.
        Err(GuardError::Dns) => {
            return Json(json!({
                "observedAt": check::now_utc(), "method": "remote",
                "engineVersion": pqc_engine::ENGINE_VERSION,
                "registryVersion": pqc_engine::registry::registry().version,
                "probeProfile": "none",
                "classification": { "verdict": "unknown", "reason": "dns", "pq_algorithms": [], "draft_algorithms": [], "classical_algorithms": [], "unrecognised_algorithms": [] },
                "error": { "code": "dns" }
            }))
            .into_response()
        }
        Err(e) => return err(StatusCode::BAD_REQUEST, e.code()),
    };
    let sni =
        (protocol == Protocol::Tls && host.parse::<IpAddr>().is_err()).then_some(host.as_str());
    let mut resp = Json(check::run(protocol, addr, sni).await).into_response();
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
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
    });
    let site_dir: String = env("SITE_DIR", "dist/site".to_string());
    let static_files = ServeDir::new(&site_dir)
        .not_found_service(ServeFile::new(format!("{site_dir}/index.html")));

    let api = Router::new()
        .route("/api/check", post(check_handler))
        .layer(RequestBodyLimitLayer::new(1024))
        .with_state(state);

    // CSP: SITE_CSP env, else the policy the site build wrote to csp.txt, else strict self-only.
    let default_csp = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
    let csp = std::env::var("SITE_CSP")
        .ok()
        .or_else(|| std::fs::read_to_string(format!("{site_dir}/csp.txt")).ok())
        .map(|c| c.trim().to_string())
        .unwrap_or_else(|| default_csp.to_string());
    let csp: &'static str = Box::leak(csp.into_boxed_str());
    let app = Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(api)
        .fallback_service(static_files)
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
