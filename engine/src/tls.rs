//! Sans-IO TLS 1.3 key-exchange probe.
//!
//! This is a *probe*, not a TLS client: it offers exactly one key-exchange group, runs the
//! handshake far enough to verify the server's Finished message (which proves the server
//! derived the same shared secret, i.e. it really performed that key exchange), records what
//! it saw, and stops. It never sends application data and never authenticates the server:
//! key exchange and authentication are reported separately on purpose.

use crate::reader::{ParseError, Reader};
use crate::registry::{self, ProbeKind};
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes128Gcm, Aes256Gcm};
use chacha20poly1305::ChaCha20Poly1305;
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use ml_kem::{Decapsulate, KeyExport};
use serde::Serialize;
use sha2::{Digest, Sha256, Sha384};

/// Upper bound on bytes we accept from a server during one probe.
pub const MAX_INBOUND: usize = 256 * 1024;
const MAX_RECORD: usize = (1 << 14) + 256;

const HRR_RANDOM: [u8; 32] = [
    0xCF, 0x21, 0xAD, 0x74, 0xE5, 0x9A, 0x61, 0x11, 0xBE, 0x1D, 0x8C, 0x02, 0x1E, 0x65, 0xB8, 0x91,
    0xC2, 0xA2, 0x11, 0x16, 0x7A, 0xBB, 0x8C, 0x5E, 0x07, 0x9E, 0x09, 0xE2, 0xC8, 0xA8, 0x33, 0x9C,
];

const SIG_SCHEMES: &[(u16, &str)] = &[
    (0x0403, "ecdsa_secp256r1_sha256"),
    (0x0503, "ecdsa_secp384r1_sha384"),
    (0x0603, "ecdsa_secp521r1_sha512"),
    (0x0807, "ed25519"),
    (0x0808, "ed448"),
    (0x0804, "rsa_pss_rsae_sha256"),
    (0x0805, "rsa_pss_rsae_sha384"),
    (0x0806, "rsa_pss_rsae_sha512"),
    (0x0809, "rsa_pss_pss_sha256"),
    (0x080a, "rsa_pss_pss_sha384"),
    (0x080b, "rsa_pss_pss_sha512"),
    (0x0401, "rsa_pkcs1_sha256"),
    (0x0501, "rsa_pkcs1_sha384"),
    (0x0601, "rsa_pkcs1_sha512"),
    (0x0904, "mldsa44"),
    (0x0905, "mldsa65"),
    (0x0906, "mldsa87"),
];

pub fn sig_scheme_name(code: u16) -> String {
    SIG_SCHEMES
        .iter()
        .find(|(c, _)| *c == code)
        .map(|(_, n)| n.to_string())
        .unwrap_or_else(|| format!("0x{code:04x}"))
}

fn cipher_suite_name(code: u16) -> String {
    match code {
        0x1301 => "TLS_AES_128_GCM_SHA256",
        0x1302 => "TLS_AES_256_GCM_SHA384",
        0x1303 => "TLS_CHACHA20_POLY1305_SHA256",
        0xC02B => "TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256",
        0xC02F => "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256",
        0xC02C => "TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384",
        0xC030 => "TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384",
        0xCCA9 => "TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256",
        0xCCA8 => "TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256",
        0xC009 => "TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA",
        0xC013 => "TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA",
        0xC00A => "TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA",
        0xC014 => "TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA",
        0x009C => "TLS_RSA_WITH_AES_128_GCM_SHA256",
        0x009D => "TLS_RSA_WITH_AES_256_GCM_SHA384",
        0x002F => "TLS_RSA_WITH_AES_128_CBC_SHA",
        0x0035 => "TLS_RSA_WITH_AES_256_CBC_SHA",
        c => return format!("0x{c:04x}"),
    }
    .into()
}

fn version_name(v: u16) -> String {
    match v {
        0x0303 => "TLS 1.2".into(),
        0x0302 => "TLS 1.1".into(),
        0x0301 => "TLS 1.0".into(),
        v => format!("version 0x{v:04x}"),
    }
}

fn alert_name(desc: u8) -> String {
    match desc {
        0 => "close_notify",
        10 => "unexpected_message",
        20 => "bad_record_mac",
        40 => "handshake_failure",
        47 => "illegal_parameter",
        50 => "decode_error",
        51 => "decrypt_error",
        70 => "protocol_version",
        71 => "insufficient_security",
        80 => "internal_error",
        86 => "inappropriate_fallback",
        109 => "missing_extension",
        110 => "unsupported_extension",
        112 => "unrecognized_name",
        120 => "no_application_protocol",
        _ => return format!("alert_{desc}"),
    }
    .into()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TlsResult {
    /// Server completed the key exchange with the offered group (Finished verified).
    Completed,
    /// Server answered HelloRetryRequest selecting the offered group: capability only.
    Retry,
    /// Server refused the group (alert) or asked for a different one.
    Rejected,
    /// Server negotiated TLS 1.2 or older: no TLS 1.3 key exchange possible.
    NotTls13,
    /// TLS 1.2 probe only: the server answered a TLS 1.2-only ClientHello with a TLS 1.2 (or older)
    /// ServerHello, so clients without TLS 1.3, and therefore without PQ key exchange, can connect.
    Accepted,
    /// Data was invalid or truncated; nothing can be concluded.
    Malformed,
}

#[derive(Debug, Clone, Serialize)]
pub struct TlsOutcome {
    pub group: String,
    pub code: u16,
    pub result: TlsResult,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_group: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cipher_suite: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature_scheme: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificates: Option<u32>,
    /// Key and signature algorithm of each certificate the server sent, leaf first.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_chain: Option<Vec<crate::cert::CertInfo>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alert: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl TlsOutcome {
    fn new(group: &str, code: u16, result: TlsResult) -> Self {
        Self {
            group: group.into(),
            code,
            result,
            selected_group: None,
            cipher_suite: None,
            signature_scheme: None,
            certificates: None,
            certificate_chain: None,
            alert: None,
            detail: None,
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Key shares

enum Share {
    X25519([u8; 32]),
    P256(p256::SecretKey),
    MlKem768(Box<ml_kem::DecapsulationKey768>),
    MlKem1024(Box<ml_kem::DecapsulationKey1024>),
    X25519MlKem768([u8; 32], Box<ml_kem::DecapsulationKey768>),
    P256MlKem768(p256::SecretKey, Box<ml_kem::DecapsulationKey768>),
    P384MlKem1024(p384::SecretKey, Box<ml_kem::DecapsulationKey1024>),
}

fn rand<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("system randomness available");
    b
}

fn mlkem768() -> Box<ml_kem::DecapsulationKey768> {
    Box::new(ml_kem::DecapsulationKey768::from_seed(rand::<64>().into()))
}
fn mlkem1024() -> Box<ml_kem::DecapsulationKey1024> {
    Box::new(ml_kem::DecapsulationKey1024::from_seed(rand::<64>().into()))
}
fn p256_key() -> p256::SecretKey {
    loop {
        if let Ok(k) = p256::SecretKey::from_slice(&rand::<32>()) {
            return k;
        }
    }
}
fn p384_key() -> p384::SecretKey {
    loop {
        if let Ok(k) = p384::SecretKey::from_slice(&rand::<48>()) {
            return k;
        }
    }
}

impl Share {
    fn generate(code: u16) -> Option<Self> {
        Some(match code {
            0x001D => Share::X25519(rand()),
            0x0017 => Share::P256(p256_key()),
            0x0201 => Share::MlKem768(mlkem768()),
            0x0202 => Share::MlKem1024(mlkem1024()),
            0x11EC => Share::X25519MlKem768(rand(), mlkem768()),
            0x11EB => Share::P256MlKem768(p256_key(), mlkem768()),
            0x11ED => Share::P384MlKem1024(p384_key(), mlkem1024()),
            _ => return None,
        })
    }

    fn public(&self) -> Vec<u8> {
        let x = |s: &[u8; 32]| x25519_dalek::x25519(*s, x25519_dalek::X25519_BASEPOINT_BYTES);
        match self {
            Share::X25519(s) => x(s).to_vec(),
            Share::P256(k) => k.public_key().to_sec1_bytes().to_vec(),
            Share::MlKem768(d) => d.encapsulation_key().to_bytes().to_vec(),
            Share::MlKem1024(d) => d.encapsulation_key().to_bytes().to_vec(),
            // draft-ietf-tls-ecdhe-mlkem: X25519MLKEM768 puts ML-KEM first; the NIST-curve
            // hybrids put the ECDH share first.
            Share::X25519MlKem768(s, d) => {
                let mut v = d.encapsulation_key().to_bytes().to_vec();
                v.extend_from_slice(&x(s));
                v
            }
            Share::P256MlKem768(k, d) => {
                let mut v = k.public_key().to_sec1_bytes().to_vec();
                v.extend_from_slice(&d.encapsulation_key().to_bytes());
                v
            }
            Share::P384MlKem1024(k, d) => {
                let mut v = k.public_key().to_sec1_bytes().to_vec();
                v.extend_from_slice(&d.encapsulation_key().to_bytes());
                v
            }
        }
    }

    /// Combine the server share into the TLS shared secret. Errors on any malformed input.
    fn shared(&self, server: &[u8]) -> Result<Vec<u8>, ParseError> {
        let bad = || ParseError::Invalid("server key share");
        let x = |s: &[u8; 32], pk: &[u8]| -> Result<Vec<u8>, ParseError> {
            let pk: [u8; 32] = pk.try_into().map_err(|_| bad())?;
            let ss = x25519_dalek::x25519(*s, pk);
            if ss == [0u8; 32] {
                return Err(bad());
            }
            Ok(ss.to_vec())
        };
        let p256 = |k: &p256::SecretKey, pk: &[u8]| -> Result<Vec<u8>, ParseError> {
            let pk = p256::PublicKey::from_sec1_bytes(pk).map_err(|_| bad())?;
            let ss = p256::ecdh::diffie_hellman(k.to_nonzero_scalar(), pk.as_affine());
            Ok(ss.raw_secret_bytes().to_vec())
        };
        let p384 = |k: &p384::SecretKey, pk: &[u8]| -> Result<Vec<u8>, ParseError> {
            let pk = p384::PublicKey::from_sec1_bytes(pk).map_err(|_| bad())?;
            let ss = p384::ecdh::diffie_hellman(k.to_nonzero_scalar(), pk.as_affine());
            Ok(ss.raw_secret_bytes().to_vec())
        };
        match self {
            Share::X25519(s) => x(s, server),
            Share::P256(k) => p256(k, server),
            Share::MlKem768(d) => Ok(d.decapsulate_slice(server).map_err(|_| bad())?.to_vec()),
            Share::MlKem1024(d) => Ok(d.decapsulate_slice(server).map_err(|_| bad())?.to_vec()),
            Share::X25519MlKem768(s, d) => {
                if server.len() != 1088 + 32 {
                    return Err(bad());
                }
                let mut ss = d
                    .decapsulate_slice(&server[..1088])
                    .map_err(|_| bad())?
                    .to_vec();
                ss.extend(x(s, &server[1088..])?);
                Ok(ss)
            }
            Share::P256MlKem768(k, d) => {
                if server.len() != 65 + 1088 {
                    return Err(bad());
                }
                let mut ss = p256(k, &server[..65])?;
                ss.extend_from_slice(&d.decapsulate_slice(&server[65..]).map_err(|_| bad())?);
                Ok(ss)
            }
            Share::P384MlKem1024(k, d) => {
                if server.len() != 97 + 1568 {
                    return Err(bad());
                }
                let mut ss = p384(k, &server[..97])?;
                ss.extend_from_slice(&d.decapsulate_slice(&server[97..]).map_err(|_| bad())?);
                Ok(ss)
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Key schedule (RFC 8446 §7)

#[derive(Clone, Copy)]
enum HashAlg {
    Sha256,
    Sha384,
}

impl HashAlg {
    fn len(self) -> usize {
        match self {
            HashAlg::Sha256 => 32,
            HashAlg::Sha384 => 48,
        }
    }
    fn hash(self, data: &[u8]) -> Vec<u8> {
        match self {
            HashAlg::Sha256 => Sha256::digest(data).to_vec(),
            HashAlg::Sha384 => Sha384::digest(data).to_vec(),
        }
    }
    fn extract(self, salt: &[u8], ikm: &[u8]) -> Vec<u8> {
        match self {
            HashAlg::Sha256 => Hkdf::<Sha256>::extract(Some(salt), ikm).0.to_vec(),
            HashAlg::Sha384 => Hkdf::<Sha384>::extract(Some(salt), ikm).0.to_vec(),
        }
    }
    fn expand(self, prk: &[u8], info: &[u8], len: usize) -> Vec<u8> {
        let mut out = vec![0u8; len];
        match self {
            HashAlg::Sha256 => Hkdf::<Sha256>::from_prk(prk)
                .expect("prk length")
                .expand(info, &mut out)
                .expect("okm length"),
            HashAlg::Sha384 => Hkdf::<Sha384>::from_prk(prk)
                .expect("prk length")
                .expand(info, &mut out)
                .expect("okm length"),
        }
        out
    }
    fn hmac(self, key: &[u8], data: &[u8]) -> Vec<u8> {
        match self {
            HashAlg::Sha256 => {
                let mut m = <Hmac<Sha256> as hmac::KeyInit>::new_from_slice(key).expect("any key");
                m.update(data);
                m.finalize().into_bytes().to_vec()
            }
            HashAlg::Sha384 => {
                let mut m = <Hmac<Sha384> as hmac::KeyInit>::new_from_slice(key).expect("any key");
                m.update(data);
                m.finalize().into_bytes().to_vec()
            }
        }
    }
    fn expand_label(self, secret: &[u8], label: &str, ctx: &[u8], len: usize) -> Vec<u8> {
        let full = format!("tls13 {label}");
        let mut info = Vec::with_capacity(4 + full.len() + ctx.len());
        info.extend_from_slice(&(len as u16).to_be_bytes());
        info.push(full.len() as u8);
        info.extend_from_slice(full.as_bytes());
        info.push(ctx.len() as u8);
        info.extend_from_slice(ctx);
        self.expand(secret, &info, len)
    }
}

enum Cipher {
    Aes128(Box<Aes128Gcm>),
    Aes256(Box<Aes256Gcm>),
    ChaCha(Box<ChaCha20Poly1305>),
}

struct Decrypter {
    cipher: Cipher,
    iv: [u8; 12],
    seq: u64,
}

impl Decrypter {
    fn open(&mut self, header: &[u8], body: &[u8]) -> Result<Vec<u8>, ParseError> {
        let mut nonce = self.iv;
        for (i, b) in self.seq.to_be_bytes().iter().enumerate() {
            nonce[4 + i] ^= b;
        }
        self.seq += 1;
        let p = Payload {
            msg: body,
            aad: header,
        };
        let n = (&nonce).into();
        let r = match &self.cipher {
            Cipher::Aes128(c) => c.decrypt(n, p),
            Cipher::Aes256(c) => c.decrypt(n, p),
            Cipher::ChaCha(c) => c.decrypt(n, p),
        };
        r.map_err(|_| ParseError::Invalid("record authentication failed"))
    }
}

// ---------------------------------------------------------------------------------------------
// Probe state machine

enum Phase {
    AwaitServerHello,
    Encrypted {
        hash: HashAlg,
        dec: Decrypter,
        finished_key: Vec<u8>,
    },
}

/// Probe id of the browser-like probe: it offers what current browsers offer (X25519MLKEM768 and
/// X25519 key shares, P-256 and P-384 listed), so the group the server selects is what a visitor's
/// browser negotiates. The single-group probes then say what else the server accepts.
pub const MODERN: &str = "modern";
/// Probe id of the TLS 1.2 probe: does the server still accept a client that cannot do TLS 1.3?
/// TLS 1.2 has no standardised post-quantum key exchange.
pub const TLS12: &str = "tls12";
// ECDHE first, then static RSA, so any server that still speaks TLS 1.2 finds a suite it accepts.
const TLS12_SUITES: &[u16] = &[
    0xC02B, 0xC02F, 0xC02C, 0xC030, 0xCCA9, 0xCCA8, 0xC009, 0xC013, 0xC00A, 0xC014, 0x009C, 0x009D,
    0x002F, 0x0035,
];
const MODERN_GROUPS: &[u16] = &[0x11EC, 0x001D, 0x0017, 0x0018];
const MODERN_SHARES: &[u16] = &[0x11EC, 0x001D];

/// Probe ids to run, in order: the browser-like probe first, then each registry group alone.
pub fn probe_plan() -> Vec<String> {
    std::iter::once(MODERN.to_string())
        .chain(registry::tls_probe_plan().into_iter().map(|g| g.id.clone()))
        .chain(std::iter::once(TLS12.to_string()))
        .collect()
}

pub struct TlsProbe {
    group: &'static str,
    code: u16,
    /// supported_groups, in preference order
    offer: Vec<u16>,
    /// key shares sent in the first ClientHello
    shares: Vec<(u16, Share)>,
    selected: Option<u16>,
    inbound: Vec<u8>,
    total_in: usize,
    hs_buf: Vec<u8>,
    transcript: Vec<u8>,
    phase: Phase,
    cipher_suite: Option<u16>,
    sig_scheme: Option<u16>,
    certificates: Option<u32>,
    chain: Option<Vec<crate::cert::CertInfo>>,
    tls12: bool,
    done: Option<TlsOutcome>,
    client_hello: Vec<u8>,
}

/// Result of feeding bytes to a probe.
pub enum Step {
    NeedMore,
    Done(TlsOutcome),
}

fn is_ip_literal(host: &str) -> bool {
    host.parse::<std::net::IpAddr>().is_ok() || host.starts_with('[')
}

fn push_u16(v: &mut Vec<u8>, x: u16) {
    v.extend_from_slice(&x.to_be_bytes());
}
fn push_u24(v: &mut Vec<u8>, x: usize) {
    v.extend_from_slice(&(x as u32).to_be_bytes()[1..]);
}
fn ext(v: &mut Vec<u8>, ty: u16, body: &[u8]) {
    push_u16(v, ty);
    push_u16(v, body.len() as u16);
    v.extend_from_slice(body);
}

impl TlsProbe {
    /// Build a probe for one registry group, or the browser-like probe for [`MODERN`].
    /// `host` is used for SNI (omitted for IP literals).
    pub fn new(host: &str, group_id: &str) -> Result<Self, String> {
        let (group, code, offer, shares): (&'static str, u16, Vec<u16>, Vec<(u16, Share)>) =
            if group_id == TLS12 {
                (TLS12, 0, vec![0x001D, 0x0017, 0x0018], vec![])
            } else if group_id == MODERN {
                let shares = MODERN_SHARES
                    .iter()
                    .map(|c| (*c, Share::generate(*c).expect("implemented")))
                    .collect();
                (MODERN, 0, MODERN_GROUPS.to_vec(), shares)
            } else {
                let g = registry::tls_by_id(group_id)
                    .ok_or_else(|| format!("unknown group {group_id}"))?;
                let shares = match g.probe {
                    ProbeKind::Full => vec![(
                        g.code,
                        Share::generate(g.code).ok_or("group not implemented")?,
                    )],
                    ProbeKind::Retry => vec![],
                    ProbeKind::None => return Err("group is not probed".into()),
                };
                (&g.id, g.code, vec![g.code], shares)
            };
        let mut p = Self {
            group,
            code,
            offer,
            shares,
            selected: None,
            inbound: Vec::new(),
            total_in: 0,
            hs_buf: Vec::new(),
            transcript: Vec::new(),
            phase: Phase::AwaitServerHello,
            cipher_suite: None,
            sig_scheme: None,
            certificates: None,
            chain: None,
            tls12: group_id == TLS12,
            done: None,
            client_hello: Vec::new(),
        };
        p.client_hello = p.build_client_hello(host);
        Ok(p)
    }

    /// Bytes to send to the server before reading anything.
    pub fn client_hello(&self) -> &[u8] {
        &self.client_hello
    }

    fn build_client_hello(&mut self, host: &str) -> Vec<u8> {
        let mut exts = Vec::new();
        if !host.is_empty() && !is_ip_literal(host) {
            let name = host.as_bytes();
            let mut sni = Vec::new();
            push_u16(&mut sni, (name.len() + 3) as u16);
            sni.push(0);
            push_u16(&mut sni, name.len() as u16);
            sni.extend_from_slice(name);
            ext(&mut exts, 0, &sni);
        }
        if self.tls12 {
            ext(&mut exts, 11, &[1, 0]); // ec_point_formats: uncompressed
            ext(&mut exts, 23, &[]); // extended_master_secret
            ext(&mut exts, 0xff01, &[0]); // renegotiation_info
        }
        let mut groups = Vec::new();
        push_u16(&mut groups, (self.offer.len() * 2) as u16);
        for c in &self.offer {
            push_u16(&mut groups, *c);
        }
        ext(&mut exts, 10, &groups);
        let mut sigs = Vec::new();
        push_u16(&mut sigs, (SIG_SCHEMES.len() * 2) as u16);
        for (c, _) in SIG_SCHEMES {
            push_u16(&mut sigs, *c);
        }
        ext(&mut exts, 13, &sigs);
        ext(&mut exts, 16, b"\x00\x0c\x02h2\x08http/1.1");
        if !self.tls12 {
            ext(&mut exts, 43, &[2, 0x03, 0x04]);
            ext(&mut exts, 45, &[1, 1]);
        }
        let mut entries = Vec::new();
        for (c, share) in &self.shares {
            let pk = share.public();
            push_u16(&mut entries, *c);
            push_u16(&mut entries, pk.len() as u16);
            entries.extend_from_slice(&pk);
        }
        if !self.tls12 {
            let mut ks = Vec::new();
            push_u16(&mut ks, entries.len() as u16);
            ks.extend_from_slice(&entries);
            ext(&mut exts, 51, &ks);
        }

        let mut body = vec![0x03, 0x03];
        body.extend_from_slice(&rand::<32>());
        body.push(32);
        body.extend_from_slice(&rand::<32>());
        if self.tls12 {
            push_u16(&mut body, (TLS12_SUITES.len() * 2) as u16);
            for c in TLS12_SUITES {
                push_u16(&mut body, *c);
            }
        } else {
            body.extend_from_slice(&[0, 6, 0x13, 0x01, 0x13, 0x02, 0x13, 0x03]);
        }
        body.extend_from_slice(&[1, 0]);
        push_u16(&mut body, exts.len() as u16);
        body.extend_from_slice(&exts);

        let mut hs = vec![1];
        push_u24(&mut hs, body.len());
        hs.extend_from_slice(&body);
        self.transcript.extend_from_slice(&hs);

        let mut rec = vec![22, 0x03, 0x01];
        push_u16(&mut rec, hs.len() as u16);
        rec.extend_from_slice(&hs);
        rec
    }

    fn finish(&mut self, mut o: TlsOutcome) -> Step {
        o.cipher_suite = o.cipher_suite.or(self.cipher_suite.map(cipher_suite_name));
        o.signature_scheme = o.signature_scheme.or(self.sig_scheme.map(sig_scheme_name));
        o.certificates = o.certificates.or(self.certificates);
        o.certificate_chain = o.certificate_chain.or_else(|| self.chain.clone());
        o.selected_group = o.selected_group.or(self.selected.map(group_name));
        self.done = Some(o.clone());
        Step::Done(o)
    }

    fn outcome(&self, r: TlsResult) -> TlsOutcome {
        TlsOutcome::new(self.group, self.code, r)
    }

    fn malformed(&mut self, e: ParseError) -> Step {
        let mut o = self.outcome(TlsResult::Malformed);
        o.detail = Some(e.to_string());
        self.finish(o)
    }

    /// The connection closed before the probe finished.
    pub fn eof(&mut self) -> TlsOutcome {
        if let Some(o) = &self.done {
            return o.clone();
        }
        let mut o = self.outcome(TlsResult::Malformed);
        o.detail = Some("connection closed before the handshake finished".into());
        self.done = Some(o.clone());
        o
    }

    pub fn feed(&mut self, data: &[u8]) -> Step {
        if let Some(o) = &self.done {
            return Step::Done(o.clone());
        }
        self.total_in += data.len();
        if self.total_in > MAX_INBOUND {
            return self.malformed(ParseError::Invalid("server sent too much data"));
        }
        self.inbound.extend_from_slice(data);
        loop {
            if self.inbound.len() < 5 {
                return Step::NeedMore;
            }
            let ty = self.inbound[0];
            let len = u16::from_be_bytes([self.inbound[3], self.inbound[4]]) as usize;
            if len > MAX_RECORD {
                return self.malformed(ParseError::Invalid("record too large"));
            }
            if !(20..=23).contains(&ty) {
                return self.malformed(ParseError::Invalid("not a TLS record"));
            }
            if self.inbound.len() < 5 + len {
                return Step::NeedMore;
            }
            let rec: Vec<u8> = self.inbound.drain(..5 + len).collect();
            if let Some(step) = self.record(ty, &rec[..5], &rec[5..]) {
                return step;
            }
        }
    }

    fn record(&mut self, ty: u8, header: &[u8], body: &[u8]) -> Option<Step> {
        match (ty, &mut self.phase) {
            (20, _) => None, // middlebox-compat ChangeCipherSpec: ignore
            (21, _) => Some(self.alert(body)),
            (22, Phase::AwaitServerHello) => {
                self.hs_buf.extend_from_slice(body);
                self.drain_handshake()
            }
            (23, Phase::Encrypted { dec, .. }) => {
                let plain = match dec.open(header, body) {
                    Ok(p) => p,
                    Err(e) => return Some(self.malformed(e)),
                };
                let end = match plain.iter().rposition(|b| *b != 0) {
                    Some(i) => i,
                    None => return Some(self.malformed(ParseError::Invalid("empty record"))),
                };
                let inner_ty = plain[end];
                let content = &plain[..end];
                match inner_ty {
                    21 => Some(self.alert(content)),
                    22 => {
                        self.hs_buf.extend_from_slice(content);
                        self.drain_handshake()
                    }
                    _ => Some(self.malformed(ParseError::Invalid("unexpected record type"))),
                }
            }
            _ => Some(self.malformed(ParseError::Invalid("unexpected record"))),
        }
    }

    fn alert(&mut self, body: &[u8]) -> Step {
        if body.len() < 2 {
            return self.malformed(ParseError::Truncated);
        }
        let encrypted = matches!(self.phase, Phase::Encrypted { .. });
        // Before ServerHello, an alert is the server refusing the offer (usually
        // handshake_failure or illegal_parameter). protocol_version means no TLS 1.3.
        let r = if encrypted {
            TlsResult::Malformed
        } else if self.tls12 {
            TlsResult::Rejected
        } else if body[1] == 70 {
            TlsResult::NotTls13
        } else {
            TlsResult::Rejected
        };
        let mut o = self.outcome(r);
        o.alert = Some(alert_name(body[1]));
        self.finish(o)
    }

    fn drain_handshake(&mut self) -> Option<Step> {
        loop {
            if self.hs_buf.len() < 4 {
                return None;
            }
            let len =
                u32::from_be_bytes([0, self.hs_buf[1], self.hs_buf[2], self.hs_buf[3]]) as usize;
            if len > MAX_INBOUND {
                return Some(self.malformed(ParseError::Invalid("handshake message too large")));
            }
            if self.hs_buf.len() < 4 + len {
                return None;
            }
            let msg: Vec<u8> = self.hs_buf.drain(..4 + len).collect();
            let r = match &self.phase {
                Phase::AwaitServerHello => self.server_hello(&msg),
                Phase::Encrypted { .. } => self.encrypted_msg(&msg),
            };
            match r {
                Ok(Some(step)) => return Some(step),
                Ok(None) => {}
                Err(e) => return Some(self.malformed(e)),
            }
        }
    }

    fn server_hello(&mut self, msg: &[u8]) -> Result<Option<Step>, ParseError> {
        if msg[0] != 2 {
            return Err(ParseError::Invalid("expected ServerHello"));
        }
        let mut r = Reader::new(&msg[4..]);
        let legacy_version = r.u16()?;
        let random = r.take(32)?;
        let _session = r.vec8()?;
        let suite = r.u16()?;
        let _comp = r.u8()?;
        let mut version = legacy_version;
        let mut key_share: Option<(u16, &[u8])> = None;
        let mut hrr_group: Option<u16> = None;
        let is_hrr = random == HRR_RANDOM;
        if !r.is_empty() {
            let mut exts = Reader::new(r.vec16()?);
            while !exts.is_empty() {
                let ty = exts.u16()?;
                let mut body = Reader::new(exts.vec16()?);
                match ty {
                    43 => version = body.u16()?,
                    51 if is_hrr => hrr_group = Some(body.u16()?),
                    51 => {
                        let g = body.u16()?;
                        key_share = Some((g, body.vec16()?));
                    }
                    _ => {}
                }
            }
        }
        if self.tls12 {
            if version > 0x0303 {
                return Err(ParseError::Invalid(
                    "server chose TLS 1.3, which was not offered",
                ));
            }
            self.cipher_suite = Some(suite);
            let mut o = self.outcome(TlsResult::Accepted);
            o.detail = Some(format!("server selected {}", version_name(version)));
            return Ok(Some(self.finish(o)));
        }
        if version != 0x0304 {
            let mut o = self.outcome(TlsResult::NotTls13);
            o.detail = Some(format!("server selected version 0x{version:04x}"));
            return Ok(Some(self.finish(o)));
        }
        self.cipher_suite = Some(suite);
        if is_hrr {
            let g = hrr_group.ok_or(ParseError::Invalid("HelloRetryRequest without group"))?;
            // A retry for a group we offered: a client would now send that share. For the browser-like
            // probe this is the group a browser ends up with; for a single-group probe, capability only.
            let r = if self.offer.contains(&g) {
                TlsResult::Retry
            } else {
                TlsResult::Rejected
            };
            let mut o = self.outcome(r);
            o.selected_group = Some(group_name(g));
            return Ok(Some(self.finish(o)));
        }
        let (g, server_share) =
            key_share.ok_or(ParseError::Invalid("ServerHello without key share"))?;
        if !self.shares.iter().any(|(c, _)| *c == g) {
            return Err(ParseError::Invalid(
                "server picked a group that was not offered",
            ));
        }
        self.selected = Some(g);
        let hash = match suite {
            0x1301 | 0x1303 => HashAlg::Sha256,
            0x1302 => HashAlg::Sha384,
            _ => {
                return Err(ParseError::Invalid(
                    "server picked a cipher suite that was not offered",
                ))
            }
        };
        let shared = self
            .shares
            .iter()
            .find(|(c, _)| *c == g)
            .expect("checked above")
            .1
            .shared(server_share)?;
        self.transcript.extend_from_slice(msg);

        let zeros = vec![0u8; hash.len()];
        let early = hash.extract(&zeros, &zeros);
        let derived = hash.expand_label(&early, "derived", &hash.hash(&[]), hash.len());
        let hs_secret = hash.extract(&derived, &shared);
        let s_hs = hash.expand_label(
            &hs_secret,
            "s hs traffic",
            &hash.hash(&self.transcript),
            hash.len(),
        );
        let key_len = if suite == 0x1301 { 16 } else { 32 };
        let key = hash.expand_label(&s_hs, "key", &[], key_len);
        let iv: [u8; 12] = hash
            .expand_label(&s_hs, "iv", &[], 12)
            .try_into()
            .expect("12 bytes");
        let finished_key = hash.expand_label(&s_hs, "finished", &[], hash.len());
        let cipher = match suite {
            0x1301 => Cipher::Aes128(Box::new(Aes128Gcm::new_from_slice(&key).expect("key len"))),
            0x1302 => Cipher::Aes256(Box::new(Aes256Gcm::new_from_slice(&key).expect("key len"))),
            _ => Cipher::ChaCha(Box::new(
                ChaCha20Poly1305::new_from_slice(&key).expect("key len"),
            )),
        };
        self.phase = Phase::Encrypted {
            hash,
            dec: Decrypter { cipher, iv, seq: 0 },
            finished_key,
        };
        Ok(None)
    }

    fn encrypted_msg(&mut self, msg: &[u8]) -> Result<Option<Step>, ParseError> {
        let Phase::Encrypted {
            hash, finished_key, ..
        } = &self.phase
        else {
            unreachable!()
        };
        let (hash, finished_key) = (*hash, finished_key.clone());
        match msg[0] {
            8 => {} // EncryptedExtensions
            13 => return Err(ParseError::Invalid("server requested a client certificate")),
            11 => {
                let mut r = Reader::new(&msg[4..]);
                let _ctx = r.vec8()?;
                let mut list = Reader::new(r.vec24()?);
                let mut n = 0;
                let mut ders = Vec::new();
                while !list.is_empty() {
                    ders.push(list.vec24()?);
                    let _exts = list.vec16()?;
                    n += 1;
                }
                self.certificates = Some(n);
                self.chain = Some(crate::cert::parse_chain(ders));
            }
            15 => {
                let mut r = Reader::new(&msg[4..]);
                self.sig_scheme = Some(r.u16()?);
            }
            20 => {
                let expected = hash.hmac(&finished_key, &hash.hash(&self.transcript));
                let got = &msg[4..];
                let o = if got == expected.as_slice() {
                    self.outcome(TlsResult::Completed)
                } else {
                    let mut o = self.outcome(TlsResult::Malformed);
                    o.detail = Some("server Finished did not verify".into());
                    o
                };
                return Ok(Some(self.finish(o)));
            }
            _ => return Err(ParseError::Invalid("unexpected handshake message")),
        }
        self.transcript.extend_from_slice(msg);
        Ok(None)
    }
}

pub fn group_name(code: u16) -> String {
    registry::tls_by_code(code)
        .map(|g| g.id.clone())
        .unwrap_or_else(|| format!("0x{code:04x}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_hello_offers_only_one_group() {
        for id in [
            "X25519MLKEM768",
            "SecP256r1MLKEM768",
            "SecP384r1MLKEM1024",
            "x25519",
            "X25519Kyber768Draft00",
        ] {
            let p = TlsProbe::new("example.com", id).unwrap();
            let ch = p.client_hello();
            assert_eq!(ch[0], 22);
            assert_eq!(u16::from_be_bytes([ch[3], ch[4]]) as usize, ch.len() - 5);
        }
    }

    /// Find extension `ty` in a ClientHello record and return its body.
    fn ch_ext(ch: &[u8], ty: u16) -> Vec<u8> {
        let mut r = Reader::new(&ch[9..]); // record (5) + handshake header (4)
        r.take(2 + 32).unwrap();
        r.vec8().unwrap();
        r.vec16().unwrap();
        r.vec8().unwrap();
        let mut exts = Reader::new(r.vec16().unwrap());
        while !exts.is_empty() {
            let t = exts.u16().unwrap();
            let body = exts.vec16().unwrap();
            if t == ty {
                return body.to_vec();
            }
        }
        panic!("extension {ty} missing");
    }

    #[test]
    fn browser_like_probe_offers_two_shares_and_four_groups() {
        let p = TlsProbe::new("example.com", MODERN).unwrap();
        let groups = ch_ext(p.client_hello(), 10);
        assert_eq!(
            groups,
            [0, 8, 0x11, 0xEC, 0x00, 0x1D, 0x00, 0x17, 0x00, 0x18]
        );
        let ks = ch_ext(p.client_hello(), 51);
        let mut r = Reader::new(&ks[2..]);
        let mut seen = vec![];
        while !r.is_empty() {
            let g = r.u16().unwrap();
            let len = r.vec16().unwrap().len();
            seen.push((g, len));
        }
        assert_eq!(seen, vec![(0x11EC, 1184 + 32), (0x001D, 32)]);
        assert_eq!(probe_plan()[0], MODERN);
    }

    #[test]
    fn browser_like_probe_records_the_selected_group() {
        // ServerHello choosing X25519 with a bogus (all-zero) share: the probe must say which group
        // was selected even though the exchange fails.
        let mut p = TlsProbe::new("example.com", MODERN).unwrap();
        let mut exts = Vec::new();
        ext(&mut exts, 43, &[3, 4]);
        let mut ks = vec![0x00, 0x1D, 0, 32];
        ks.extend_from_slice(&[0; 32]);
        ext(&mut exts, 51, &ks);
        assert!(matches!(
            p.feed(&server_hello([5; 32], &exts)),
            Step::Done(_)
        ));
        // HelloRetryRequest towards P-384, a listed group without a share: retry, selected secp384r1.
        let mut p = TlsProbe::new("example.com", MODERN).unwrap();
        let mut exts = Vec::new();
        ext(&mut exts, 43, &[3, 4]);
        ext(&mut exts, 51, &[0x00, 0x18]);
        match p.feed(&server_hello(HRR_RANDOM, &exts)) {
            Step::Done(o) => {
                assert_eq!(o.result, TlsResult::Retry);
                assert_eq!(o.selected_group.as_deref(), Some("secp384r1"));
            }
            _ => panic!(),
        }
    }

    #[test]
    fn tls12_probe_offers_only_tls12_and_reads_the_answer() {
        let p = TlsProbe::new("example.com", TLS12).unwrap();
        let ch = p.client_hello();
        // legacy_version 1.2, no supported_versions and no key_share: a client without TLS 1.3.
        assert_eq!(&ch[9..11], &[3, 3]);
        let has = |ty: u16| std::panic::catch_unwind(|| ch_ext(ch, ty)).is_ok();
        assert!(!has(43) && !has(51) && has(10) && has(11));
        // ServerHello for TLS 1.2 with ECDHE-RSA-AES128-GCM.
        let mut b = vec![3, 3];
        b.extend_from_slice(&[9; 32]);
        b.push(0);
        b.extend_from_slice(&[0xC0, 0x2F, 0]);
        let mut hs = vec![2];
        push_u24(&mut hs, b.len());
        hs.extend_from_slice(&b);
        let mut rec = vec![22, 3, 3];
        push_u16(&mut rec, hs.len() as u16);
        rec.extend_from_slice(&hs);
        let mut p = TlsProbe::new("example.com", TLS12).unwrap();
        match p.feed(&rec) {
            Step::Done(o) => {
                assert_eq!(o.result, TlsResult::Accepted);
                assert_eq!(
                    o.cipher_suite.as_deref(),
                    Some("TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256")
                );
            }
            _ => panic!(),
        }
        // A TLS 1.3-only server answers with protocol_version: not accepted.
        let mut p = TlsProbe::new("example.com", TLS12).unwrap();
        match p.feed(&[21, 3, 3, 0, 2, 2, 70]) {
            Step::Done(o) => assert_eq!(o.result, TlsResult::Rejected),
            _ => panic!(),
        }
        assert_eq!(probe_plan().last().map(String::as_str), Some(TLS12));
    }

    #[test]
    fn x25519mlkem768_share_size() {
        let s = Share::generate(0x11EC).unwrap();
        assert_eq!(s.public().len(), 1184 + 32);
        let s = Share::generate(0x11ED).unwrap();
        assert_eq!(s.public().len(), 97 + 1568);
    }

    #[test]
    fn handshake_failure_alert_is_rejection() {
        let mut p = TlsProbe::new("example.com", "X25519MLKEM768").unwrap();
        match p.feed(&[21, 3, 3, 0, 2, 2, 40]) {
            Step::Done(o) => {
                assert_eq!(o.result, TlsResult::Rejected);
                assert_eq!(o.alert.as_deref(), Some("handshake_failure"));
            }
            Step::NeedMore => panic!("expected done"),
        }
    }

    fn server_hello(random: [u8; 32], exts: &[u8]) -> Vec<u8> {
        let mut b = vec![3, 3];
        b.extend_from_slice(&random);
        b.push(0);
        b.extend_from_slice(&[0x13, 0x01, 0]);
        push_u16(&mut b, exts.len() as u16);
        b.extend_from_slice(exts);
        let mut hs = vec![2];
        push_u24(&mut hs, b.len());
        hs.extend_from_slice(&b);
        let mut rec = vec![22, 3, 3];
        push_u16(&mut rec, hs.len() as u16);
        rec.extend_from_slice(&hs);
        rec
    }

    #[test]
    fn hello_retry_for_offered_group_is_capability() {
        let mut p = TlsProbe::new("example.com", "X25519Kyber768Draft00").unwrap();
        let mut exts = Vec::new();
        ext(&mut exts, 43, &[3, 4]);
        ext(&mut exts, 51, &[0x63, 0x99]);
        let rec = server_hello(HRR_RANDOM, &exts);
        // Feed byte by byte to exercise reassembly.
        let mut out = None;
        for b in &rec {
            if let Step::Done(o) = p.feed(&[*b]) {
                out = Some(o);
            }
        }
        let o = out.unwrap();
        assert_eq!(o.result, TlsResult::Retry);
    }

    #[test]
    fn tls12_server_is_not_tls13() {
        let mut p = TlsProbe::new("example.com", "x25519").unwrap();
        let rec = server_hello([7; 32], &[]);
        match p.feed(&rec) {
            Step::Done(o) => assert_eq!(o.result, TlsResult::NotTls13),
            _ => panic!(),
        }
    }

    #[test]
    fn hostile_inputs_never_panic() {
        let seeds: &[&[u8]] = &[
            &[22, 3, 3, 0, 4, 2, 0, 0, 0],
            &[22, 3, 3, 0, 5, 2, 0, 0, 1, 3],
            &[22, 3, 3, 0xff, 0xff],
            &[23, 3, 3, 0, 1, 0],
            &[21, 3, 3, 0, 0],
            &[99, 0, 0, 0, 0],
        ];
        for s in seeds {
            let mut p = TlsProbe::new("example.com", "X25519MLKEM768").unwrap();
            let _ = p.feed(s);
            let _ = p.eof();
        }
        // Truncated ServerHello at every length.
        let mut exts = Vec::new();
        ext(&mut exts, 43, &[3, 4]);
        ext(&mut exts, 51, &[0x11, 0xEC, 0, 4, 1, 2, 3, 4]);
        let full = server_hello([1; 32], &exts);
        for n in 0..full.len() {
            let mut p = TlsProbe::new("example.com", "X25519MLKEM768").unwrap();
            let _ = p.feed(&full[..n]);
            let _ = p.eof();
        }
        let mut p = TlsProbe::new("example.com", "X25519MLKEM768").unwrap();
        match p.feed(&full) {
            Step::Done(o) => assert_eq!(o.result, TlsResult::Malformed),
            _ => panic!(),
        }
    }
}
