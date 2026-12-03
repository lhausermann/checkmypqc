//! Native CLI around the sans-IO engine, for maintainers:
//!   cargo run --example probe -- tls example.com 443
//!   cargo run --example probe -- ssh example.com 22
use pqc_engine::{classify, registry, ssh, tls};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

fn connect(host: &str, port: u16) -> std::io::Result<TcpStream> {
    let s = TcpStream::connect((host, port))?;
    s.set_read_timeout(Some(Duration::from_secs(10)))?;
    Ok(s)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (proto, host) = (args[1].as_str(), args[2].as_str());
    let port: u16 = args
        .get(3)
        .map(|p| p.parse().unwrap())
        .unwrap_or(if proto == "ssh" { 22 } else { 443 });
    let obs = if proto == "tls" {
        let mut probes = vec![];
        for g in registry::tls_probe_plan() {
            let mut p = tls::TlsProbe::new(host, &g.id).unwrap();
            let outcome = match connect(host, port) {
                Err(e) => {
                    eprintln!("{}: {e}", g.id);
                    continue;
                }
                Ok(mut s) => {
                    s.write_all(p.client_hello()).unwrap();
                    let mut buf = [0u8; 8192];
                    loop {
                        match s.read(&mut buf) {
                            Ok(0) | Err(_) => break p.eof(),
                            Ok(n) => {
                                if let tls::Step::Done(o) = p.feed(&buf[..n]) {
                                    break o;
                                }
                            }
                        }
                    }
                }
            };
            println!("{}", serde_json::to_string(&outcome).unwrap());
            probes.push(serde_json::json!({"group": outcome.group, "result": outcome.result}));
        }
        serde_json::json!({"protocol": "tls", "probes": probes})
    } else {
        let mut p = ssh::SshProbe::new();
        let mut s = connect(host, port).expect("connect");
        s.write_all(&p.client_hello()).unwrap();
        let mut buf = [0u8; 8192];
        let o = loop {
            match s.read(&mut buf) {
                Ok(0) | Err(_) => break p.eof(),
                Ok(n) => {
                    if let ssh::Step::Done(o) = p.feed(&buf[..n]) {
                        break o;
                    }
                }
            }
        };
        println!("{}", serde_json::to_string(&o).unwrap());
        serde_json::json!({"protocol": "ssh", "ssh": o})
    };
    let obs: classify::ObservationInput = serde_json::from_value(obs).unwrap();
    println!(
        "=> {}",
        serde_json::to_string(&classify::classify(&obs)).unwrap()
    );
}
