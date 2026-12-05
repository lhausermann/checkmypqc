//! Runs the sans-IO engine probes over real TCP connections to one validated address.

use crate::guard::Protocol;
use pqc_engine::{classify, registry, ssh, tls};
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::watch;

pub const ATTEMPT_TIMEOUT: Duration = Duration::from_secs(10);
/// Once any probe of a check has had an answer, the others get this much longer before they count as
/// silent. Some servers never answer an offer they don't support; waiting the full timeout for each
/// of those probes only makes visitors wait.
pub const GRACE_AFTER_ANSWER: Duration = Duration::from_secs(3);
const EXCERPT_BYTES_PER_PROBE: usize = 1024;
const MAX_EXCERPT_HEX: usize = 16 * 1024;

#[derive(Debug)]
enum ConnError {
    Timeout,
    /// Connected, then the server never answered before the deadline.
    Silent,
    Refused,
    Unreachable,
}

impl ConnError {
    fn code(&self) -> &'static str {
        match self {
            ConnError::Timeout => "timeout",
            ConnError::Silent => "silent",
            ConnError::Refused => "refused",
            ConnError::Unreachable => "unreachable",
        }
    }
}

trait Probe {
    fn hello(&self) -> Vec<u8>;
    /// Some(outcome json) when done.
    fn feed(&mut self, data: &[u8]) -> Option<Value>;
    fn eof(&mut self) -> Value;
    /// Bytes the probe wants sent after reading (SSH: the ML-KEM exchange).
    fn outgoing(&mut self) -> Vec<u8> {
        Vec::new()
    }
    /// A usable result if the server goes quiet midway (SSH: the lists read before the exchange).
    fn partial(&mut self) -> Option<Value> {
        None
    }
}

impl Probe for tls::TlsProbe {
    fn hello(&self) -> Vec<u8> {
        self.client_hello().to_vec()
    }
    fn feed(&mut self, d: &[u8]) -> Option<Value> {
        match tls::TlsProbe::feed(self, d) {
            tls::Step::Done(o) => Some(serde_json::to_value(o).expect("serialisable")),
            tls::Step::NeedMore => None,
        }
    }
    fn eof(&mut self) -> Value {
        serde_json::to_value(tls::TlsProbe::eof(self)).expect("serialisable")
    }
}

impl Probe for ssh::SshProbe {
    fn hello(&self) -> Vec<u8> {
        self.client_hello()
    }
    fn feed(&mut self, d: &[u8]) -> Option<Value> {
        match ssh::SshProbe::feed(self, d) {
            ssh::Step::Done(o) => Some(serde_json::to_value(o).expect("serialisable")),
            ssh::Step::NeedMore => None,
        }
    }
    fn eof(&mut self) -> Value {
        serde_json::to_value(ssh::SshProbe::eof(self)).expect("serialisable")
    }
    fn outgoing(&mut self) -> Vec<u8> {
        ssh::SshProbe::outgoing(self)
    }
    fn partial(&mut self) -> Option<Value> {
        self.has_result().then(|| Probe::eof(self))
    }
}

/// One TCP connection for one probe. `answered` is shared by the probes of one check: the first probe
/// that receives any bytes sets it, and the others then get `GRACE_AFTER_ANSWER` more before they are
/// counted as silent.
async fn converse<P: Probe>(
    addr: SocketAddr,
    mut probe: P,
    answered: Option<Arc<watch::Sender<bool>>>,
) -> Result<(Value, Vec<u8>), ConnError> {
    let deadline = tokio::time::Instant::now() + ATTEMPT_TIMEOUT;
    let mut s = tokio::time::timeout_at(deadline, TcpStream::connect(addr))
        .await
        .map_err(|_| ConnError::Timeout)?
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::ConnectionRefused => ConnError::Refused,
            _ => ConnError::Unreachable,
        })?;
    let mut rx = answered.as_ref().map(|tx| tx.subscribe());
    let run = async {
        let _ = s.set_nodelay(true);
        s.write_all(&probe.hello())
            .await
            .map_err(|_| ConnError::Unreachable)?;
        let mut buf = vec![0u8; 16 * 1024];
        let mut excerpt = Vec::new();
        let cutoff = async {
            match rx.as_mut() {
                Some(rx) => {
                    let _ = rx.wait_for(|v| *v).await;
                    tokio::time::sleep(GRACE_AFTER_ANSWER).await;
                }
                None => std::future::pending::<()>().await,
            }
        };
        tokio::pin!(cutoff);
        loop {
            let n = tokio::select! {
                r = s.read(&mut buf) => r.unwrap_or(0),
                _ = &mut cutoff => return Err(ConnError::Silent),
            };
            if n == 0 {
                return Ok((probe.eof(), excerpt));
            }
            if let Some(tx) = &answered {
                tx.send_replace(true);
            }
            if excerpt.len() < EXCERPT_BYTES_PER_PROBE {
                let take = n.min(EXCERPT_BYTES_PER_PROBE - excerpt.len());
                excerpt.extend_from_slice(&buf[..take]);
            }
            if let Some(o) = probe.feed(&buf[..n]) {
                return Ok((o, excerpt));
            }
            let out = probe.outgoing();
            if !out.is_empty() {
                s.write_all(&out)
                    .await
                    .map_err(|_| ConnError::Unreachable)?;
            }
        }
    };
    // Connected: running out of time now means the server stayed silent. Dropping the stream closes it.
    let r = match tokio::time::timeout_at(deadline, run).await {
        Ok(r) => r,
        Err(_) => Err(ConnError::Silent),
    };
    match r {
        Err(ConnError::Silent) => probe
            .partial()
            .map(|o| (o, Vec::new()))
            .ok_or(ConnError::Silent),
        r => r,
    }
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn endpoint(addr: SocketAddr) -> String {
    match addr {
        SocketAddr::V4(a) => a.to_string(),
        SocketAddr::V6(a) => format!("[{}]:{}", a.ip(), a.port()),
    }
}

fn base(profile: &str, addr: SocketAddr) -> serde_json::Map<String, Value> {
    let mut m = serde_json::Map::new();
    m.insert("observedAt".into(), json!(now_utc()));
    m.insert("method".into(), json!("remote"));
    m.insert("engineVersion".into(), json!(pqc_engine::ENGINE_VERSION));
    m.insert(
        "registryVersion".into(),
        json!(registry::registry().version),
    );
    m.insert("probeProfile".into(), json!(profile));
    m.insert("endpoint".into(), json!(endpoint(addr)));
    m
}

fn classify_value(v: Value) -> Value {
    let obs: classify::ObservationInput =
        serde_json::from_value(v).expect("well-formed observation");
    serde_json::to_value(classify::classify(&obs)).expect("serialisable")
}

/// Run a full check. `sni` is the hostname (None for IP literals).
pub async fn run(protocol: Protocol, addr: SocketAddr, sni: Option<&str>) -> Value {
    match protocol {
        Protocol::Tls => {
            let plan = tls::probe_plan();
            let answered = Arc::new(watch::channel(false).0);
            // One connection per probe, in parallel: the browser-like probe, each group alone, TLS 1.2.
            let tasks = plan.into_iter().map(|id| {
                let host = sni.unwrap_or("").to_string();
                let answered = answered.clone();
                async move {
                    let probe =
                        tls::TlsProbe::new(&host, &id).expect("registry group is probeable");
                    (id, converse(addr, probe, Some(answered)).await)
                }
            });
            let results = futures::future::join_all(tasks).await;
            let mut probes = Vec::new();
            let mut ok = Vec::new();
            let mut excerpt = String::new();
            let mut last_err = None;
            for (id, r) in results {
                match r {
                    Ok((o, bytes)) => {
                        ok.push(json!({ "group": o["group"], "result": o["result"], "selected_group": o["selected_group"], "certificate_chain": o["certificate_chain"] }));
                        if excerpt.len() < MAX_EXCERPT_HEX {
                            excerpt.push_str(&format!("# {id}\n{}\n", hex(&bytes)));
                        }
                        probes.push(o);
                    }
                    Err(e) => {
                        last_err = Some(e.code());
                        probes.push(json!({ "group": id, "result": "error", "detail": e.code() }));
                    }
                }
            }
            let error = if ok.is_empty() { last_err } else { None };
            let mut m = base("tls-v3-browser-groups-tls12", addr);
            m.insert(
                "classification".into(),
                classify_value(json!({ "protocol": "tls", "probes": ok, "error": error })),
            );
            m.insert("tls".into(), Value::Array(probes));
            if let Some(code) = error {
                m.insert("error".into(), json!({ "code": code }));
            }
            excerpt.truncate(MAX_EXCERPT_HEX);
            if !excerpt.is_empty() {
                m.insert("excerpt".into(), json!(excerpt));
            }
            Value::Object(m)
        }
        Protocol::Ssh => {
            let mut m = base("ssh-v2-kexinit-mlkem", addr);
            match converse(addr, ssh::SshProbe::new(), None).await {
                Ok((o, bytes)) => {
                    m.insert(
                        "classification".into(),
                        classify_value(json!({ "protocol": "ssh", "ssh": o })),
                    );
                    m.insert("ssh".into(), o);
                    let mut h = hex(&bytes);
                    h.truncate(MAX_EXCERPT_HEX);
                    m.insert("excerpt".into(), json!(h));
                }
                Err(e) => {
                    m.insert(
                        "classification".into(),
                        classify_value(json!({ "protocol": "ssh", "error": e.code() })),
                    );
                    m.insert("error".into(), json!({ "code": e.code() }));
                }
            }
            Value::Object(m)
        }
    }
}

/// RFC 3339 UTC timestamp without pulling in a date crate.
pub fn now_utc() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // Civil-from-days (Howard Hinnant).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}
