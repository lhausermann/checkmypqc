//! Native CLI around the sans-IO engine, for maintainers and the benchmark (`make bench`):
//!   cargo run --example probe -- tls example.com 443
//!   cargo run --example probe -- ssh example.com 22
//!   cargo run --example probe -- --json tls example.com 443   (one JSON line, for scripts)
//!
//! Like the hosted checker, the TLS probes run in parallel, one connection per group, and each
//! connection has an overall deadline of ATTEMPT_TIMEOUT.
use pqc_engine::{classify, ssh, tls};
use serde_json::{json, Value};
use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

const ATTEMPT_TIMEOUT: Duration = Duration::from_secs(10);

fn resolve(host: &str, port: u16) -> std::io::Result<SocketAddr> {
    let addrs: Vec<SocketAddr> = (host, port).to_socket_addrs()?.collect();
    addrs
        .iter()
        .find(|a| a.is_ipv4())
        .or(addrs.first())
        .copied()
        .ok_or_else(|| std::io::Error::new(ErrorKind::NotFound, "no address"))
}

/// Drive one probe over one TCP connection. Err = connection-level failure (code like the server's).
fn converse<T>(
    addr: SocketAddr,
    hello: &[u8],
    mut feed: impl FnMut(&[u8]) -> Option<T>,
    eof: impl FnOnce() -> T,
) -> Result<T, &'static str> {
    let deadline = Instant::now() + ATTEMPT_TIMEOUT;
    let mut s = TcpStream::connect_timeout(&addr, ATTEMPT_TIMEOUT).map_err(|e| match e.kind() {
        ErrorKind::ConnectionRefused => "refused",
        ErrorKind::TimedOut | ErrorKind::WouldBlock => "timeout",
        _ => "unreachable",
    })?;
    let _ = s.set_nodelay(true);
    s.write_all(hello).map_err(|_| "unreachable")?;
    let mut buf = [0u8; 16 * 1024];
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err("silent");
        }
        s.set_read_timeout(Some(left)).map_err(|_| "unreachable")?;
        match s.read(&mut buf) {
            Ok(0) => return Ok(eof()),
            Ok(n) => {
                if let Some(o) = feed(&buf[..n]) {
                    return Ok(o);
                }
            }
            // Connected, but no answer before the deadline.
            Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => {
                return Err("silent")
            }
            Err(_) => return Ok(eof()),
        }
    }
}

fn tls_probes(host: &str, addr: SocketAddr) -> Vec<Value> {
    let plan = tls::probe_plan();
    std::thread::scope(|sc| {
        let handles: Vec<_> = plan
            .into_iter()
            .map(|id| {
                sc.spawn(move || {
                    let mut p = tls::TlsProbe::new(host, &id).expect("registry group is probeable");
                    let hello = p.client_hello().to_vec();
                    let res = {
                        let pp = std::cell::RefCell::new(&mut p);
                        converse(
                            addr,
                            &hello,
                            |d| match pp.borrow_mut().feed(d) {
                                tls::Step::Done(o) => Some(o),
                                tls::Step::NeedMore => None,
                            },
                            || pp.borrow_mut().eof(),
                        )
                    };
                    match res {
                        Ok(o) => serde_json::to_value(o).unwrap(),
                        Err(code) => json!({"group": id, "result": "error", "detail": code}),
                    }
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    })
}

fn ssh_probe(addr: SocketAddr) -> Result<Value, &'static str> {
    let mut p = ssh::SshProbe::new();
    let hello = p.client_hello();
    let pp = std::cell::RefCell::new(&mut p);
    converse(
        addr,
        &hello,
        |d| match pp.borrow_mut().feed(d) {
            ssh::Step::Done(o) => Some(serde_json::to_value(o).unwrap()),
            ssh::Step::NeedMore => None,
        },
        || serde_json::to_value(pp.borrow_mut().eof()).unwrap(),
    )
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
                .map(|p| json!({"group": p["group"], "result": p["result"], "selected_group": p["selected_group"]}))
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
