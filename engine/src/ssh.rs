//! Sans-IO SSH key-exchange probe (RFC 4253 §4.2, §7.1).
//!
//! Sends an identification string and a KEXINIT, reads the server's identification and KEXINIT.
//! When mlkem768x25519-sha256 is negotiated, it also starts that exchange (RFC 10042) and checks the
//! server's reply, then stops: the exchange is not completed and no user authentication is attempted.

use crate::reader::{ParseError, Reader};
use ml_kem::{Decapsulate, KeyExport};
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

/// Default client key-exchange lists of OpenSSH releases, from `myproposal.h` (KEX_CLIENT_KEX) at the
/// release tags V_10_0_P1, V_9_9_P1 and V_9_0_P1 of openssh-portable. Used to tell an administrator
/// what each generation of clients negotiates with this server (RFC 4253 §7.1: first client choice the
/// server supports). The last profile is a client without any post-quantum method.
pub const CLIENT_PROFILES: &[(&str, &[&str])] = &[
    (
        "openssh_10",
        &[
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
        ],
    ),
    (
        "openssh_9_9",
        &[
            "sntrup761x25519-sha512",
            "sntrup761x25519-sha512@openssh.com",
            "mlkem768x25519-sha256",
            "curve25519-sha256",
            "curve25519-sha256@libssh.org",
            "ecdh-sha2-nistp256",
            "ecdh-sha2-nistp384",
            "ecdh-sha2-nistp521",
            "diffie-hellman-group-exchange-sha256",
            "diffie-hellman-group16-sha512",
            "diffie-hellman-group18-sha512",
            "diffie-hellman-group14-sha256",
        ],
    ),
    (
        "openssh_9_0",
        &[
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
        ],
    ),
    (
        "classical_client",
        &[
            "curve25519-sha256",
            "curve25519-sha256@libssh.org",
            "ecdh-sha2-nistp256",
            "ecdh-sha2-nistp384",
            "ecdh-sha2-nistp521",
            "diffie-hellman-group-exchange-sha256",
            "diffie-hellman-group16-sha512",
            "diffie-hellman-group18-sha512",
            "diffie-hellman-group14-sha256",
        ],
    ),
];

/// RFC 10042: mlkem768x25519-sha256. C_INIT = ML-KEM-768 encapsulation key (1184) || X25519 key (32);
/// S_REPLY = ML-KEM-768 ciphertext (1088) || X25519 key (32).
const MLKEM_KEX: &str = "mlkem768x25519-sha256";
const S_REPLY_LEN: usize = 1088 + 32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SshResult {
    /// Identification and KEXINIT read: algorithms advertised.
    Advertised,
    /// As Advertised, and the server answered an mlkem768x25519-sha256 exchange with a well-formed
    /// reply (correct ciphertext and key sizes). The exchange itself is not completed.
    Exchanged,
    NotSsh,
    Malformed,
}

#[derive(Debug, Clone, Serialize)]
pub struct ClientOutcome {
    pub client: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kex: Option<String>,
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
    /// What each OpenSSH generation (and a classical-only client) would negotiate.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub client_outcomes: Vec<ClientOutcome>,
    /// OpenSSH version from the banner, e.g. "9.6". A hint only: distributions backport and banners
    /// can be changed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub openssh_version: Option<String>,
    /// Host key type and signature algorithm the server used in its exchange reply.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exchange_host_key: Option<String>,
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
            client_outcomes: vec![],
            openssh_version: None,
            exchange_host_key: None,
            detail: Some(detail),
        }
    }
}

pub enum Step {
    NeedMore,
    Done(SshOutcome),
}

enum Stage {
    Banner,
    KexInit,
    /// KEXINIT read, our ML-KEM exchange sent, waiting for the server's reply.
    Reply {
        kexinit: Box<SshOutcome>,
        dk: Box<ml_kem::DecapsulationKey768>,
        x: [u8; 32],
    },
}

pub struct SshProbe {
    buf: Vec<u8>,
    total_in: usize,
    banner: Option<String>,
    lines: usize,
    stage: Stage,
    out: Vec<u8>,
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

/// Binary packet without encryption or MAC (RFC 4253 §6), padded to 8 bytes.
fn packet(payload: &[u8]) -> Vec<u8> {
    let mut pad = 8 - ((5 + payload.len()) % 8);
    if pad < 4 {
        pad += 8;
    }
    let mut out = Vec::with_capacity(5 + payload.len() + pad);
    out.extend_from_slice(&((1 + payload.len() + pad) as u32).to_be_bytes());
    out.push(pad as u8);
    out.extend_from_slice(payload);
    out.extend(std::iter::repeat_n(0u8, pad));
    out
}

/// "SSH-2.0-OpenSSH_9.6p1 Ubuntu-3" -> "9.6"
fn openssh_version(banner: &str) -> Option<String> {
    let rest = banner.split("OpenSSH_").nth(1)?;
    let v: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    (!v.is_empty()).then_some(v)
}

fn client_outcomes(server_kex: &[String]) -> Vec<ClientOutcome> {
    CLIENT_PROFILES
        .iter()
        .map(|(client, list)| ClientOutcome {
            client: client.to_string(),
            kex: list
                .iter()
                .find(|c| server_kex.iter().any(|s| s == *c))
                .map(|s| s.to_string()),
        })
        .collect()
}

impl SshProbe {
    pub fn new() -> Self {
        Self {
            buf: Vec::new(),
            total_in: 0,
            banner: None,
            lines: 0,
            stage: Stage::Banner,
            out: Vec::new(),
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
        out.extend_from_slice(&packet(&payload));
        out
    }

    /// Bytes the host must send now (the ML-KEM exchange packet once the KEXINIT is read).
    pub fn outgoing(&mut self) -> Vec<u8> {
        std::mem::take(&mut self.out)
    }

    fn finish(&mut self, o: SshOutcome) -> Step {
        self.done = Some(o.clone());
        Step::Done(o)
    }

    /// The connection closed, or the host gave up waiting. After the KEXINIT, the advertised lists
    /// are still a valid result.
    pub fn eof(&mut self) -> SshOutcome {
        if let Some(o) = &self.done {
            return o.clone();
        }
        let o = match &self.stage {
            Stage::Reply { kexinit, .. } => {
                let mut o = (**kexinit).clone();
                o.detail = Some("no reply to the post-quantum exchange".into());
                o
            }
            _ if self.banner.is_none() => SshOutcome::fail(
                SshResult::NotSsh,
                None,
                "no SSH identification received".into(),
            ),
            _ => SshOutcome::fail(
                SshResult::Malformed,
                self.banner.clone(),
                "connection closed before KEXINIT".into(),
            ),
        };
        self.done = Some(o.clone());
        o
    }

    /// The KEXINIT has been read, so `eof` would return a usable result.
    pub fn has_result(&self) -> bool {
        matches!(self.stage, Stage::Reply { .. })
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
                self.stage = Stage::KexInit;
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

        loop {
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
            let pkt: Vec<u8> = self.buf.drain(..4 + packet_len).skip(4).collect();
            let payload = match payload_of(&pkt) {
                Ok(p) => p,
                Err(e) => {
                    let o = self.on_error(e);
                    return self.finish(o);
                }
            };
            if let Some(step) = self.on_packet(payload) {
                return step;
            }
        }
    }

    /// A protocol error after the KEXINIT keeps the advertised result; before it, nothing is known.
    fn on_error(&mut self, e: ParseError) -> SshOutcome {
        match std::mem::replace(&mut self.stage, Stage::KexInit) {
            Stage::Reply { mut kexinit, .. } => {
                kexinit.detail = Some(format!("exchange reply not usable: {e}"));
                *kexinit
            }
            _ => SshOutcome::fail(SshResult::Malformed, self.banner.clone(), e.to_string()),
        }
    }

    fn on_packet(&mut self, payload: Vec<u8>) -> Option<Step> {
        let Some(&ty) = payload.first() else {
            let o = self.on_error(ParseError::Truncated);
            return Some(self.finish(o));
        };
        // SSH_MSG_IGNORE and SSH_MSG_DEBUG may appear at any time.
        if ty == 2 || ty == 4 {
            return None;
        }
        match &self.stage {
            Stage::KexInit => {
                let o = match self.parse_kexinit(&payload) {
                    Ok(o) => o,
                    Err(e) => {
                        let o = self.on_error(e);
                        return Some(self.finish(o));
                    }
                };
                if o.negotiated_kex.as_deref() != Some(MLKEM_KEX) {
                    return Some(self.finish(o));
                }
                // Start the hybrid exchange: SSH_MSG_KEX_HYBRID_INIT (30), string C_INIT.
                let mut seed = [0u8; 64];
                getrandom::fill(&mut seed).expect("system randomness available");
                let dk = Box::new(ml_kem::DecapsulationKey768::from_seed(seed.into()));
                let mut x = [0u8; 32];
                getrandom::fill(&mut x).expect("system randomness available");
                let mut c_init = dk.encapsulation_key().to_bytes().to_vec();
                c_init.extend_from_slice(&x25519_dalek::x25519(
                    x,
                    x25519_dalek::X25519_BASEPOINT_BYTES,
                ));
                let mut p = vec![30u8];
                p.extend_from_slice(&(c_init.len() as u32).to_be_bytes());
                p.extend_from_slice(&c_init);
                self.out.extend_from_slice(&packet(&p));
                self.stage = Stage::Reply {
                    kexinit: Box::new(o),
                    dk,
                    x,
                };
                None
            }
            Stage::Reply { .. } => {
                let o = match self.parse_reply(&payload) {
                    Ok(o) => o,
                    Err(e) => self.on_error(e),
                };
                Some(self.finish(o))
            }
            Stage::Banner => None,
        }
    }

    fn parse_kexinit(&self, payload: &[u8]) -> Result<SshOutcome, ParseError> {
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
            client_outcomes: client_outcomes(&kex),
            openssh_version: self.banner.as_deref().and_then(openssh_version),
            kex_algorithms: kex,
            host_key_algorithms: hostkey,
            negotiated_kex: negotiated,
            exchange_host_key: None,
            detail: None,
        })
    }

    /// SSH_MSG_KEX_HYBRID_REPLY (31): string K_S, string S_REPLY, string signature.
    fn parse_reply(&mut self, payload: &[u8]) -> Result<SshOutcome, ParseError> {
        let Stage::Reply { kexinit, dk, x } = &self.stage else {
            unreachable!()
        };
        let mut r = Reader::new(payload);
        match r.u8()? {
            31 => {}
            1 => return Err(ParseError::Invalid("server disconnected")),
            _ => {
                return Err(ParseError::Invalid(
                    "unexpected message instead of the exchange reply",
                ))
            }
        }
        let host_key = r.vec32()?;
        let s_reply = r.vec32()?;
        let signature = r.vec32()?;
        if s_reply.len() != S_REPLY_LEN {
            return Err(ParseError::Invalid("exchange reply has the wrong size"));
        }
        // Decapsulation always yields a key (implicit rejection), so this only checks the format.
        dk.decapsulate_slice(&s_reply[..1088])
            .map_err(|_| ParseError::Invalid("invalid ML-KEM ciphertext"))?;
        let pk: [u8; 32] = s_reply[1088..].try_into().expect("32 bytes");
        if x25519_dalek::x25519(*x, pk) == [0u8; 32] {
            return Err(ParseError::Invalid(
                "invalid X25519 key in the exchange reply",
            ));
        }
        let name = |b: &[u8]| -> Option<String> {
            let n = Reader::new(b).vec32().ok()?;
            parse_name_list(n).ok()?.into_iter().next()
        };
        let mut o = (**kexinit).clone();
        o.result = SshResult::Exchanged;
        o.exchange_host_key = match (name(host_key), name(signature)) {
            (Some(k), Some(s)) if k == s => Some(k),
            (Some(k), Some(s)) => Some(format!("{k} ({s})")),
            (Some(k), None) => Some(k),
            _ => None,
        };
        Ok(o)
    }
}

/// Strip length-prefixed framing: padding_length, payload, padding (no MAC before NEWKEYS).
fn payload_of(pkt: &[u8]) -> Result<Vec<u8>, ParseError> {
    let (&pad, rest) = pkt.split_first().ok_or(ParseError::Truncated)?;
    let pad = pad as usize;
    if pad + 1 > pkt.len() {
        return Err(ParseError::Invalid("invalid padding"));
    }
    Ok(rest[..rest.len() - pad].to_vec())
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
        for chunk in data.chunks(7) {
            assert!(matches!(p.feed(chunk), Step::NeedMore));
        }
        // ML-KEM negotiated: the probe now sends SSH_MSG_KEX_HYBRID_INIT with a 1216-byte C_INIT.
        let out = p.outgoing();
        assert_eq!(out[5], 30);
        assert_eq!(u32::from_be_bytes([out[6], out[7], out[8], out[9]]), 1216);
        assert!(p.outgoing().is_empty());
        assert!(p.has_result());
        // No reply (closed or timed out): the advertised lists are still the result.
        let o = p.eof();
        assert_eq!(o.result, SshResult::Advertised);
        assert_eq!(o.banner.as_deref(), Some("SSH-2.0-OpenSSH_10.0"));
        assert_eq!(o.openssh_version.as_deref(), Some("10.0"));
        assert_eq!(o.negotiated_kex.as_deref(), Some("mlkem768x25519-sha256"));
        let by = |c: &str| {
            o.client_outcomes
                .iter()
                .find(|x| x.client == c)
                .unwrap()
                .kex
                .clone()
        };
        assert_eq!(by("openssh_10").as_deref(), Some("mlkem768x25519-sha256"));
        assert_eq!(by("openssh_9_9").as_deref(), Some("sntrup761x25519-sha512"));
        assert_eq!(by("openssh_9_0").as_deref(), Some("curve25519-sha256"));
        assert_eq!(by("classical_client").as_deref(), Some("curve25519-sha256"));
    }

    fn reply_packet(k_s_type: &str, s_reply: &[u8]) -> Vec<u8> {
        let mut blob = Vec::new();
        name_list(&mut blob, k_s_type);
        blob.extend_from_slice(&[0, 0, 0, 1, 7]);
        let mut sig = Vec::new();
        name_list(&mut sig, k_s_type);
        sig.extend_from_slice(&[0, 0, 0, 1, 9]);
        let mut p = vec![31u8];
        for part in [&blob[..], s_reply, &sig[..]] {
            p.extend_from_slice(&(part.len() as u32).to_be_bytes());
            p.extend_from_slice(part);
        }
        packet(&p)
    }

    #[test]
    fn mlkem_exchange_reply_is_checked() {
        let mut p = SshProbe::new();
        let _ = p.feed(&server_bytes("mlkem768x25519-sha256,curve25519-sha256"));
        let _ = p.outgoing();
        // Well-formed reply: real-sized ciphertext and a valid X25519 point (the basepoint image of 1).
        let mut s_reply = vec![0x42u8; 1088];
        s_reply.extend_from_slice(&x25519_dalek::x25519(
            [1; 32],
            x25519_dalek::X25519_BASEPOINT_BYTES,
        ));
        match p.feed(&reply_packet("ssh-ed25519", &s_reply)) {
            Step::Done(o) => {
                assert_eq!(o.result, SshResult::Exchanged);
                assert_eq!(o.exchange_host_key.as_deref(), Some("ssh-ed25519"));
            }
            _ => panic!(),
        }
        // Wrong size: the advertised result stays, with the reason in detail.
        let mut p = SshProbe::new();
        let _ = p.feed(&server_bytes("mlkem768x25519-sha256"));
        match p.feed(&reply_packet("ssh-ed25519", &[0u8; 100])) {
            Step::Done(o) => {
                assert_eq!(o.result, SshResult::Advertised);
                assert!(o.detail.unwrap().contains("wrong size"));
            }
            _ => panic!(),
        }
    }

    #[test]
    fn sntrup_servers_are_not_sent_an_exchange() {
        let mut p = SshProbe::new();
        match p.feed(&server_bytes("sntrup761x25519-sha512,curve25519-sha256")) {
            Step::Done(o) => {
                assert_eq!(o.result, SshResult::Advertised);
                assert_eq!(o.negotiated_kex.as_deref(), Some("sntrup761x25519-sha512"));
            }
            _ => panic!(),
        }
        assert!(p.outgoing().is_empty());
        assert_eq!(
            openssh_version("SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13"),
            Some("9.6".into())
        );
        assert_eq!(openssh_version("SSH-2.0-dropbear_2022.83"), None);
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
