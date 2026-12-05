//! Native CLI around the sans-IO engine, for maintainers and the benchmark (`make bench`):
//!   cargo run --example probe -- tls example.com 443
//!   cargo run --example probe -- ssh example.com 22
//!   cargo run --example probe -- --json tls example.com 443   (one JSON line, for scripts)
//!
//! Like the hosted checker, the TLS probes run in parallel, one connection per probe, each with an
//! overall deadline of ATTEMPT_TIMEOUT, shortened to GRACE_AFTER_ANSWER once any probe has an answer.
use pqc_engine::{classify, ssh, tls};
use serde_json::{json, Value};
use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const ATTEMPT_TIMEOUT: Duration = Duration::from_secs(10);
const GRACE_AFTER_ANSWER: Duration = Duration::from_secs(3);

fn resolve(host: &str, port: u16) -> std::io::Result<SocketAddr> {
    let addrs: Vec<SocketAddr> = (host, port).to_socket_addrs()?.collect();
    addrs
        .iter()
        .find(|a| a.is_ipv4())
        .or(addrs.first())
        .copied()
        .ok_or_else(|| std::io::Error::new(ErrorKind::NotFound, "no address"))
}

/// What the CLI needs from a probe; mirrors the hosted checker (server/src/check.rs).
trait Conv {
    fn hello(&self) -> Vec<u8>;
    fn feed(&mut self, d: &[u8]) -> Option<Value>;
    fn eof(&mut self) -> Value;
    fn outgoing(&mut self) -> Vec<u8> {
        Vec::new()
    }
    fn partial(&mut self) -> Option<Value> {
        None
    }
}

impl Conv for tls::TlsProbe {
    fn hello(&self) -> Vec<u8> {
        self.client_hello().to_vec()
    }
    fn feed(&mut self, d: &[u8]) -> Option<Value> {
        match tls::TlsProbe::feed(self, d) {
            tls::Step::Done(o) => Some(serde_json::to_value(o).unwrap()),
            tls::Step::NeedMore => None,
        }
    }
    fn eof(&mut self) -> Value {
        serde_json::to_value(tls::TlsProbe::eof(self)).unwrap()
    }
}

impl Conv for ssh::SshProbe {
    fn hello(&self) -> Vec<u8> {
        self.client_hello()
    }
    fn feed(&mut self, d: &[u8]) -> Option<Value> {
        match ssh::SshProbe::feed(self, d) {
            ssh::Step::Done(o) => Some(serde_json::to_value(o).unwrap()),
            ssh::Step::NeedMore => None,
        }
    }
    fn eof(&mut self) -> Value {
        serde_json::to_value(ssh::SshProbe::eof(self)).unwrap()
    }
    fn outgoing(&mut self) -> Vec<u8> {
        ssh::SshProbe::outgoing(self)
    }
    fn partial(&mut self) -> Option<Value> {
        self.has_result().then(|| Conv::eof(self))
    }
}

/// Shared by the probes of one check: when the first one got an answer.
type FirstAnswer = Mutex<Option<Instant>>;

/// Drive one probe over one TCP connection. Err = connection-level failure (code like the server's).
/// After any probe of the same check has had an answer, this one gets GRACE_AFTER_ANSWER more.
fn converse(
    addr: SocketAddr,
    probe: &mut dyn Conv,
    first: Option<&FirstAnswer>,
) -> Result<Value, &'static str> {
    let deadline = Instant::now() + ATTEMPT_TIMEOUT;
    let mut s = TcpStream::connect_timeout(&addr, ATTEMPT_TIMEOUT).map_err(|e| match e.kind() {
        ErrorKind::ConnectionRefused => "refused",
        ErrorKind::TimedOut | ErrorKind::WouldBlock => "timeout",
        _ => "unreachable",
    })?;
    let _ = s.set_nodelay(true);
    s.write_all(&probe.hello()).map_err(|_| "unreachable")?;
    let mut buf = [0u8; 16 * 1024];
    let silent = |probe: &mut dyn Conv| probe.partial().ok_or("silent");
    loop {
        let grace_end = first
            .and_then(|f| *f.lock().unwrap())
            .map(|t| t + GRACE_AFTER_ANSWER);
        let end = grace_end.map_or(deadline, |g| g.min(deadline));
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return silent(probe);
        }
        // Short reads so a grace period that starts while we wait is noticed.
        s.set_read_timeout(Some(left.min(Duration::from_millis(200))))
            .map_err(|_| "unreachable")?;
        match s.read(&mut buf) {
            Ok(0) => return Ok(probe.eof()),
            Ok(n) => {
                if let Some(f) = first {
                    f.lock().unwrap().get_or_insert_with(Instant::now);
                }
                if let Some(o) = probe.feed(&buf[..n]) {
                    return Ok(o);
                }
                let out = probe.outgoing();
                if !out.is_empty() {
                    s.write_all(&out).map_err(|_| "unreachable")?;
                }
            }
            Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => continue,
            Err(_) => return Ok(probe.eof()),
        }
    }
}

fn tls_probes(host: &str, addr: SocketAddr) -> Vec<Value> {
    let plan = tls::probe_plan();
    let first: FirstAnswer = Mutex::new(None);
    let first = &first;
    std::thread::scope(|sc| {
        let handles: Vec<_> = plan
            .into_iter()
            .map(|id| {
                sc.spawn(move || {
                    let mut p = tls::TlsProbe::new(host, &id).expect("registry group is probeable");
                    match converse(addr, &mut p, Some(first)) {
                        Ok(o) => o,
                        Err(code) => json!({"group": id, "result": "error", "detail": code}),
                    }
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    })
}

fn ssh_probe(addr: SocketAddr) -> Result<Value, &'static str> {
    converse(addr, &mut ssh::SshProbe::new(), None)
}

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let as_json = args.first().is_some_and(|a| a == "--json");
    if as_json {
        args.remove(0);
    }
    if args.len() < 2 {
        eprintln!("usage: probe [--json] tls|ssh HOST [PORT]");
        std::process::exit(1);
    }
    let (proto, host) = (args[0].as_str(), args[1].as_str());
    let port: u16 = args
        .get(2)
        .map(|p| p.parse().expect("port"))
        .unwrap_or(if proto == "ssh" { 22 } else { 443 });
    let started = Instant::now();

    let (observation, detail): (Value, Value) = match resolve(host, port) {
        Err(_) => (json!({"protocol": proto, "error": "dns"}), json!([])),
        Ok(addr) if proto == "tls" => {
            let probes = tls_probes(host, addr);
            let ok: Vec<Value> = probes
                .iter()
                .filter(|p| p["result"] != "error")
                .map(|p| json!({"group": p["group"], "result": p["result"], "selected_group": p["selected_group"], "certificate_chain": p["certificate_chain"]}))
                .collect();
            let error = if ok.is_empty() {
                probes
                    .iter()
                    .find_map(|p| p["detail"].as_str().map(str::to_owned))
            } else {
                None
            };
            (
                json!({"protocol": "tls", "probes": ok, "error": error}),
                Value::Array(probes),
            )
        }
        Ok(addr) => match ssh_probe(addr) {
            Ok(o) => (json!({"protocol": "ssh", "ssh": o}), o),
            Err(code) => (
                json!({"protocol": "ssh", "error": code}),
                json!({"error": code}),
            ),
        },
    };
    let obs: classify::ObservationInput = serde_json::from_value(observation).unwrap();
    let c = serde_json::to_value(classify::classify(&obs)).unwrap();
    let wall_ms = started.elapsed().as_millis() as u64;

    if as_json {
        println!(
            "{}",
            json!({"engine": pqc_engine::ENGINE_VERSION, "protocol": proto, "host": host, "port": port,
                   "wall_ms": wall_ms, "classification": c, "probes": detail})
        );
    } else {
        if let Value::Array(ps) = &detail {
            for p in ps {
                println!("{p}");
            }
        } else {
            println!("{detail}");
        }
        println!("=> {c}  ({wall_ms} ms)");
    }
}
