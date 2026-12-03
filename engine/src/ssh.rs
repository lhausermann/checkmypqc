//! Sans-IO SSH key-exchange probe (RFC 4253 §4.2, §7.1).
//!
//! Sends an identification string and a KEXINIT, reads the server's identification and
//! KEXINIT, then stops. No key exchange is completed, no user authentication is attempted.

use crate::reader::{ParseError, Reader};
use serde::Serialize;

pub const MAX_INBOUND: usize = 64 * 1024;
const MAX_LINE: usize = 255;
const MAX_PRE_BANNER_LINES: usize = 32;
const MAX_PACKET: usize = 35_000;

pub const CLIENT_ID: &str = concat!("SSH-2.0-checkmypqc_", env!("CARGO_PKG_VERSION"));

/// Ordered like a current OpenSSH client so "negotiated" reflects what a modern client gets.
pub const CLIENT_KEX: &[&str] = &[
    "mlkem768x25519-sha256",
    "sntrup761x25519-sha512",
    "sntrup761x25519-sha512@openssh.com",
    "curve25519-sha256",
    "curve25519-sha256@libssh.org",
    "ecdh-sha2-nistp256",
    "ecdh-sha2-nistp384",
    "ecdh-sha2-nistp521",
    "diffie-hellman-group-exchange-sha256",
    "diffie-hellman-group16-sha512",
    "diffie-hellman-group18-sha512",
    "diffie-hellman-group14-sha256",
    "ext-info-c",
];
const CLIENT_HOSTKEY: &str = "ssh-ed25519,ecdsa-sha2-nistp256,ecdsa-sha2-nistp384,ecdsa-sha2-nistp521,rsa-sha2-512,rsa-sha2-256";
const CLIENT_CIPHER: &str = "chacha20-poly1305@openssh.com,aes128-gcm@openssh.com,aes256-gcm@openssh.com,aes128-ctr,aes192-ctr,aes256-ctr";
const CLIENT_MAC: &str =
    "hmac-sha2-256-etm@openssh.com,hmac-sha2-512-etm@openssh.com,hmac-sha2-256,hmac-sha2-512";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SshResult {
    Advertised,
    NotSsh,
    Malformed,
}

#[derive(Debug, Clone, Serialize)]
pub struct SshOutcome {
    pub result: SshResult,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub banner: Option<String>,
    pub kex_algorithms: Vec<String>,
    pub host_key_algorithms: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub negotiated_kex: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl SshOutcome {
    fn fail(result: SshResult, banner: Option<String>, detail: String) -> Self {
        Self {
            result,
            banner,
            kex_algorithms: vec![],
            host_key_algorithms: vec![],
            negotiated_kex: None,
            detail: Some(detail),
        }
    }
}

pub enum Step {
    NeedMore,
    Done(SshOutcome),
}

pub struct SshProbe {
    buf: Vec<u8>,
    total_in: usize,
    banner: Option<String>,
    lines: usize,
    done: Option<SshOutcome>,
}

impl Default for SshProbe {
    fn default() -> Self {
        Self::new()
    }
}

fn name_list(v: &mut Vec<u8>, s: &str) {
    v.extend_from_slice(&(s.len() as u32).to_be_bytes());
    v.extend_from_slice(s.as_bytes());
}

/// Printable US-ASCII only (RFC 4251 name-lists); anything else is rejected.
fn parse_name_list(b: &[u8]) -> Result<Vec<String>, ParseError> {
    if b.is_empty() {
        return Ok(vec![]);
    }
    if !b.iter().all(|c| (0x21..=0x7e).contains(c)) {
        return Err(ParseError::Invalid("invalid name-list"));
    }
    let s = std::str::from_utf8(b).map_err(|_| ParseError::Invalid("invalid name-list"))?;
    Ok(s.split(',')
        .filter(|x| !x.is_empty())
        .map(String::from)
        .collect())
}

impl SshProbe {
    pub fn new() -> Self {
        Self {
            buf: Vec::new(),
            total_in: 0,
            banner: None,
            lines: 0,
            done: None,
        }
    }

    /// Identification line followed by our KEXINIT packet.
    pub fn client_hello(&self) -> Vec<u8> {
        let mut out = format!("{CLIENT_ID}\r\n").into_bytes();
        let mut payload = vec![20u8];
        let mut cookie = [0u8; 16];
        getrandom::fill(&mut cookie).expect("system randomness available");
        payload.extend_from_slice(&cookie);
        name_list(&mut payload, &CLIENT_KEX.join(","));
        name_list(&mut payload, CLIENT_HOSTKEY);
        name_list(&mut payload, CLIENT_CIPHER);
        name_list(&mut payload, CLIENT_CIPHER);
        name_list(&mut payload, CLIENT_MAC);
        name_list(&mut payload, CLIENT_MAC);
        name_list(&mut payload, "none");
        name_list(&mut payload, "none");
        name_list(&mut payload, "");
        name_list(&mut payload, "");
        payload.push(0);
        payload.extend_from_slice(&[0, 0, 0, 0]);
        let mut pad = 8 - ((5 + payload.len()) % 8);
        if pad < 4 {
            pad += 8;
        }
        let packet_len = 1 + payload.len() + pad;
        out.extend_from_slice(&(packet_len as u32).to_be_bytes());
        out.push(pad as u8);
        out.extend_from_slice(&payload);
        out.extend(std::iter::repeat_n(0u8, pad));
        out
    }

    fn finish(&mut self, o: SshOutcome) -> Step {
        self.done = Some(o.clone());
        Step::Done(o)
    }

    pub fn eof(&mut self) -> SshOutcome {
        if let Some(o) = &self.done {
            return o.clone();
        }
        let o = if self.banner.is_none() {
            SshOutcome::fail(
                SshResult::NotSsh,
                None,
                "no SSH identification received".into(),
            )
        } else {
            SshOutcome::fail(
                SshResult::Malformed,
                self.banner.clone(),
                "connection closed before KEXINIT".into(),
            )
        };
        self.done = Some(o.clone());
        o
    }

    pub fn feed(&mut self, data: &[u8]) -> Step {
        if let Some(o) = &self.done {
            return Step::Done(o.clone());
        }
        self.total_in += data.len();
        if self.total_in > MAX_INBOUND {
            let o = SshOutcome::fail(
                SshResult::Malformed,
                self.banner.clone(),
                "server sent too much data".into(),
            );
            return self.finish(o);
        }
        self.buf.extend_from_slice(data);

        while self.banner.is_none() {
            let Some(nl) = self.buf.iter().position(|b| *b == b'\n') else {
                if self.buf.len() > MAX_LINE {
                    let o = SshOutcome::fail(
                        SshResult::NotSsh,
                        None,
                        "no SSH identification received".into(),
                    );
                    return self.finish(o);
                }
                return Step::NeedMore;
            };
            let line: Vec<u8> = self.buf.drain(..=nl).collect();
            let line = String::from_utf8_lossy(&line)
                .trim_end_matches(['\r', '\n'])
                .to_string();
            if line.starts_with("SSH-") {
                if !(line.starts_with("SSH-2.0-") || line.starts_with("SSH-1.99-")) {
                    let o = SshOutcome::fail(
                        SshResult::NotSsh,
                        Some(line),
                        "server does not speak SSH 2.0".into(),
                    );
                    return self.finish(o);
                }
                let printable: String = line
                    .chars()
                    .filter(|c| c.is_ascii_graphic() || *c == ' ')
                    .take(MAX_LINE)
                    .collect();
                self.banner = Some(printable);
            } else {
                self.lines += 1;
                if self.lines > MAX_PRE_BANNER_LINES || line.len() > MAX_LINE {
                    let o = SshOutcome::fail(
                        SshResult::NotSsh,
                        None,
                        "no SSH identification received".into(),
                    );
                    return self.finish(o);
                }
            }
        }

        if self.buf.len() < 5 {
            return Step::NeedMore;
        }
        let packet_len =
            u32::from_be_bytes([self.buf[0], self.buf[1], self.buf[2], self.buf[3]]) as usize;
        if !(5..=MAX_PACKET).contains(&packet_len) {
            let o = SshOutcome::fail(
                SshResult::Malformed,
                self.banner.clone(),
                "invalid packet length".into(),
            );
            return self.finish(o);
        }
        if self.buf.len() < 4 + packet_len {
            return Step::NeedMore;
        }
        let packet = self.buf[4..4 + packet_len].to_vec();
        let o = match self.parse_kexinit(&packet) {
            Ok(o) => o,
            Err(e) => SshOutcome::fail(SshResult::Malformed, self.banner.clone(), e.to_string()),
        };
        self.finish(o)
    }

    fn parse_kexinit(&self, packet: &[u8]) -> Result<SshOutcome, ParseError> {
        let mut r = Reader::new(packet);
        let pad = r.u8()? as usize;
        if pad + 1 > packet.len() {
            return Err(ParseError::Invalid("invalid padding"));
        }
        let payload = &packet[1..packet.len() - pad];
        let mut p = Reader::new(payload);
        if p.u8()? != 20 {
            return Err(ParseError::Invalid("expected KEXINIT"));
        }
        p.take(16)?;
        let kex = parse_name_list(p.vec32()?)?;
        let hostkey = parse_name_list(p.vec32()?)?;
        let negotiated = CLIENT_KEX
            .iter()
            .filter(|c| !c.starts_with("ext-info"))
            .find(|c| kex.iter().any(|s| s == *c))
            .map(|s| s.to_string());
        Ok(SshOutcome {
            result: SshResult::Advertised,
            banner: self.banner.clone(),
            kex_algorithms: kex,
            host_key_algorithms: hostkey,
            negotiated_kex: negotiated,
            detail: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server_bytes(kex: &str) -> Vec<u8> {
        let mut payload = vec![20u8];
        payload.extend_from_slice(&[0; 16]);
        name_list(&mut payload, kex);
        name_list(&mut payload, "ssh-ed25519");
        for _ in 0..8 {
            name_list(&mut payload, "none");
        }
        payload.extend_from_slice(&[0, 0, 0, 0, 0]);
        let pad = 4;
        let mut out = b"SSH-2.0-OpenSSH_10.0\r\n".to_vec();
        out.extend_from_slice(&((1 + payload.len() + pad) as u32).to_be_bytes());
        out.push(pad as u8);
        out.extend_from_slice(&payload);
        out.extend_from_slice(&[0; 4]);
        out
    }

    #[test]
    fn client_kexinit_is_well_formed() {
        let hello = SshProbe::new().client_hello();
        let nl = hello.iter().position(|b| *b == b'\n').unwrap();
        let pkt = &hello[nl + 1..];
        let len = u32::from_be_bytes([pkt[0], pkt[1], pkt[2], pkt[3]]) as usize;
        assert_eq!(len + 4, pkt.len());
        assert_eq!((len + 4) % 8, 0);
    }

    #[test]
    fn reads_openssh10_kexinit() {
        let mut p = SshProbe::new();
        let data = server_bytes(
            "mlkem768x25519-sha256,sntrup761x25519-sha512,curve25519-sha256,ext-info-s",
        );
        let mut out = None;
        for chunk in data.chunks(7) {
            if let Step::Done(o) = p.feed(chunk) {
                out = Some(o);
            }
        }
        let o = out.unwrap();
        assert_eq!(o.result, SshResult::Advertised);
        assert_eq!(o.banner.as_deref(), Some("SSH-2.0-OpenSSH_10.0"));
        assert_eq!(o.negotiated_kex.as_deref(), Some("mlkem768x25519-sha256"));
    }

    #[test]
    fn http_server_is_not_ssh() {
        let mut p = SshProbe::new();
        let _ = p.feed(b"HTTP/1.1 400 Bad Request\r\n");
        let o = p.eof();
        assert_eq!(o.result, SshResult::NotSsh);
    }

    #[test]
    fn truncated_and_hostile_never_panic() {
        let full = server_bytes("curve25519-sha256");
        for n in 0..full.len() {
            let mut p = SshProbe::new();
            let _ = p.feed(&full[..n]);
            let _ = p.eof();
        }
        let mut p = SshProbe::new();
        let _ = p.feed(b"SSH-2.0-x\r\n\xff\xff\xff\xff\x05");
        let _ = p.eof();
        let mut p = SshProbe::new();
        let mut bad = b"SSH-2.0-x\r\n".to_vec();
        bad.extend_from_slice(&[0, 0, 0, 12, 200, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        let _ = p.feed(&bad);
        let mut p = SshProbe::new();
        let _ = p.feed(&vec![b'a'; 10_000]);
        assert!(matches!(p.eof().result, SshResult::NotSsh));
    }
}
