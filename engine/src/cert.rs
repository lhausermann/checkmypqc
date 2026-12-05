//! Minimal, bounds-checked reading of X.509 certificates (RFC 5280) from the TLS Certificate message.
//!
//! Only what the result needs: the public key algorithm (with RSA size or EC curve) and the signature
//! algorithm of each certificate. No validation, no trust decision: authentication is reported, not
//! judged. Unknown algorithms are shown by OID, never guessed.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CertInfo {
    /// e.g. "ECDSA P-256", "RSA 2048", "Ed25519", "ML-DSA-65", or "OID 1.2.3" when unknown
    pub key: String,
    /// e.g. "ECDSA with SHA-256", "RSA PKCS#1 with SHA-256", "ML-DSA-65"
    pub signature: String,
    /// true: post-quantum key (ML-DSA); false: classical; absent: not recognised
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pq: Option<bool>,
    /// Issuer and subject are identical: a root certificate the server chose to send.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub self_signed: bool,
}

struct Der<'a> {
    buf: &'a [u8],
}

impl<'a> Der<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Self { buf }
    }
    /// Next TLV: (tag, content). Supports definite lengths up to 4 bytes.
    fn tlv(&mut self) -> Option<(u8, &'a [u8])> {
        let (&tag, rest) = self.buf.split_first()?;
        let (&l0, rest) = rest.split_first()?;
        let (len, rest) = if l0 < 0x80 {
            (l0 as usize, rest)
        } else {
            let n = (l0 & 0x7f) as usize;
            if n == 0 || n > 4 || rest.len() < n {
                return None;
            }
            let len = rest[..n].iter().fold(0usize, |a, b| (a << 8) | *b as usize);
            (len, &rest[n..])
        };
        if rest.len() < len {
            return None;
        }
        self.buf = &rest[len..];
        Some((tag, &rest[..len]))
    }
    fn expect(&mut self, tag: u8) -> Option<&'a [u8]> {
        match self.tlv()? {
            (t, c) if t == tag => Some(c),
            _ => None,
        }
    }
}

const SEQ: u8 = 0x30;
const OID: u8 = 0x06;
const INT: u8 = 0x02;
const BITS: u8 = 0x03;

fn oid_string(b: &[u8]) -> Option<String> {
    let (&first, rest) = b.split_first()?;
    let mut parts = vec![
        (first / 40).min(2) as u64,
        (first as u64) - 40 * (first / 40).min(2) as u64,
    ];
    let mut v: u64 = 0;
    for &x in rest {
        v = v.checked_mul(128)? | (x & 0x7f) as u64;
        if x & 0x80 == 0 {
            parts.push(v);
            v = 0;
        }
    }
    Some(
        parts
            .iter()
            .map(u64::to_string)
            .collect::<Vec<_>>()
            .join("."),
    )
}

/// AlgorithmIdentifier ::= SEQUENCE { algorithm OID, parameters ANY OPTIONAL }
fn alg_id(content: &[u8]) -> Option<(String, Option<String>)> {
    let mut d = Der::new(content);
    let oid = oid_string(d.expect(OID)?)?;
    let param = match d.tlv() {
        Some((OID, p)) => oid_string(p),
        _ => None,
    };
    Some((oid, param))
}

fn signature_name(oid: &str) -> String {
    match oid {
        "1.2.840.113549.1.1.11" => "RSA PKCS#1 with SHA-256",
        "1.2.840.113549.1.1.12" => "RSA PKCS#1 with SHA-384",
        "1.2.840.113549.1.1.13" => "RSA PKCS#1 with SHA-512",
        "1.2.840.113549.1.1.5" => "RSA PKCS#1 with SHA-1",
        "1.2.840.113549.1.1.10" => "RSA-PSS",
        "1.2.840.10045.4.3.2" => "ECDSA with SHA-256",
        "1.2.840.10045.4.3.3" => "ECDSA with SHA-384",
        "1.2.840.10045.4.3.4" => "ECDSA with SHA-512",
        "1.3.101.112" => "Ed25519",
        "1.3.101.113" => "Ed448",
        // RFC 9881
        "2.16.840.1.101.3.4.3.17" => "ML-DSA-44",
        "2.16.840.1.101.3.4.3.18" => "ML-DSA-65",
        "2.16.840.1.101.3.4.3.19" => "ML-DSA-87",
        other => return format!("OID {other}"),
    }
    .into()
}

/// Bit length of an RSA modulus from the subjectPublicKey BIT STRING (RSAPublicKey ::= SEQUENCE { n, e }).
fn rsa_bits(bitstring: &[u8]) -> Option<usize> {
    let (_unused, key) = bitstring.split_first()?;
    let seq = Der::new(key).expect(SEQ)?;
    let n = Der::new(seq).expect(INT)?;
    let n = &n[n.iter().position(|b| *b != 0)?..];
    let top = *n.first()?;
    Some((n.len() - 1) * 8 + (8 - top.leading_zeros() as usize))
}

fn key_name(alg: &str, param: Option<&str>, bits: &[u8]) -> (String, Option<bool>) {
    match (alg, param) {
        ("1.2.840.113549.1.1.1", _) => (
            rsa_bits(bits).map_or("RSA".into(), |n| format!("RSA {n}")),
            Some(false),
        ),
        ("1.2.840.10045.2.1", Some("1.2.840.10045.3.1.7")) => ("ECDSA P-256".into(), Some(false)),
        ("1.2.840.10045.2.1", Some("1.3.132.0.34")) => ("ECDSA P-384".into(), Some(false)),
        ("1.2.840.10045.2.1", Some("1.3.132.0.35")) => ("ECDSA P-521".into(), Some(false)),
        ("1.2.840.10045.2.1", _) => ("ECDSA".into(), Some(false)),
        ("1.3.101.112", _) => ("Ed25519".into(), Some(false)),
        ("1.3.101.113", _) => ("Ed448".into(), Some(false)),
        ("2.16.840.1.101.3.4.3.17", _) => ("ML-DSA-44".into(), Some(true)),
        ("2.16.840.1.101.3.4.3.18", _) => ("ML-DSA-65".into(), Some(true)),
        ("2.16.840.1.101.3.4.3.19", _) => ("ML-DSA-87".into(), Some(true)),
        (other, _) => (format!("OID {other}"), None),
    }
}

/// Parse one DER certificate. None if it is not a well-formed certificate.
pub fn parse(der: &[u8]) -> Option<CertInfo> {
    let cert = Der::new(der).expect(SEQ)?;
    let mut c = Der::new(cert);
    let tbs = c.expect(SEQ)?;
    let (sig_oid, _) = alg_id(c.expect(SEQ)?)?;
    let mut t = Der::new(tbs);
    let (mut tag, mut content) = t.tlv()?;
    if tag == 0xA0 {
        // [0] EXPLICIT version
        (tag, content) = t.tlv()?;
    }
    if tag != INT {
        return None; // serialNumber
    }
    let _ = content;
    t.expect(SEQ)?; // signature AlgorithmIdentifier (same as outer)
    let issuer = t.expect(SEQ)?;
    t.expect(SEQ)?; // validity
    let subject = t.expect(SEQ)?;
    let mut spki = Der::new(t.expect(SEQ)?);
    let (alg, param) = alg_id(spki.expect(SEQ)?)?;
    let bits = spki.expect(BITS)?;
    let (key, pq) = key_name(&alg, param.as_deref(), bits);
    Some(CertInfo {
        key,
        signature: signature_name(&sig_oid),
        pq,
        self_signed: issuer == subject,
    })
}

/// Parse a list of certificates; malformed entries are skipped, at most 10 are read.
pub fn parse_chain<'a>(certs: impl IntoIterator<Item = &'a [u8]>) -> Vec<CertInfo> {
    certs.into_iter().take(10).filter_map(parse).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tlv(tag: u8, content: &[u8]) -> Vec<u8> {
        let mut v = vec![tag];
        let n = content.len();
        if n < 0x80 {
            v.push(n as u8);
        } else if n < 0x100 {
            v.extend_from_slice(&[0x81, n as u8]);
        } else {
            v.extend_from_slice(&[0x82, (n >> 8) as u8, n as u8]);
        }
        v.extend_from_slice(content);
        v
    }
    fn seq(parts: &[Vec<u8>]) -> Vec<u8> {
        tlv(SEQ, &parts.concat())
    }
    fn oid(bytes: &[u8]) -> Vec<u8> {
        tlv(OID, bytes)
    }
    // 1.2.840.10045.2.1 id-ecPublicKey, 1.2.840.10045.3.1.7 prime256v1, 1.2.840.10045.4.3.2 ecdsa-with-SHA256
    const EC_PUB: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01];
    const P256: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07];
    const ECDSA_SHA256: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x04, 0x03, 0x02];
    // 2.16.840.1.101.3.4.3.18 id-ml-dsa-65
    const MLDSA65: &[u8] = &[0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x12];
    // 1.2.840.113549.1.1.1 rsaEncryption, 1.2.840.113549.1.1.11 sha256WithRSAEncryption
    const RSA: &[u8] = &[0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x01];
    const RSA_SHA256: &[u8] = &[0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x0B];

    fn cert(key_alg: Vec<u8>, key_bits: Vec<u8>, sig: &[u8]) -> Vec<u8> {
        let sig_alg = seq(&[oid(sig)]);
        let name = seq(&[]);
        let tbs = seq(&[
            tlv(0xA0, &tlv(INT, &[2])),
            tlv(INT, &[1]),
            sig_alg.clone(),
            name.clone(),
            seq(&[]),
            name,
            seq(&[key_alg, tlv(BITS, &key_bits)]),
        ]);
        seq(&[tbs, sig_alg, tlv(BITS, &[0, 1, 2])])
    }

    #[test]
    fn reads_ecdsa_p256() {
        let c = cert(
            seq(&[oid(EC_PUB), oid(P256)]),
            vec![0, 4, 1, 2],
            ECDSA_SHA256,
        );
        let i = parse(&c).unwrap();
        assert_eq!(i.key, "ECDSA P-256");
        assert_eq!(i.signature, "ECDSA with SHA-256");
        assert_eq!(i.pq, Some(false));
        assert!(
            i.self_signed,
            "the test certificate has identical issuer and subject"
        );
    }

    #[test]
    fn reads_ml_dsa_65() {
        let c = cert(seq(&[oid(MLDSA65)]), vec![0; 40], MLDSA65);
        let i = parse(&c).unwrap();
        assert_eq!(
            (i.key.as_str(), i.signature.as_str(), i.pq),
            ("ML-DSA-65", "ML-DSA-65", Some(true))
        );
    }

    #[test]
    fn reads_rsa_2048_size() {
        let mut n = vec![0x00, 0xC0];
        n.extend(vec![0xAB; 255]); // 256-byte modulus with the top bit set = 2048 bits
        let rsa_pub = seq(&[tlv(INT, &n), tlv(INT, &[1, 0, 1])]);
        let mut bits = vec![0];
        bits.extend(rsa_pub);
        let c = cert(seq(&[oid(RSA), tlv(0x05, &[])]), bits, RSA_SHA256);
        let i = parse(&c).unwrap();
        assert_eq!(i.key, "RSA 2048");
        assert_eq!(i.signature, "RSA PKCS#1 with SHA-256");
    }

    #[test]
    fn unknown_algorithms_are_shown_by_oid() {
        let c = cert(
            seq(&[oid(&[0x2B, 0x06, 0x01])]),
            vec![0],
            &[0x2B, 0x06, 0x02],
        );
        let i = parse(&c).unwrap();
        assert_eq!(i.key, "OID 1.3.6.1");
        assert_eq!(i.pq, None);
    }

    #[test]
    fn hostile_input_never_panics() {
        let good = cert(seq(&[oid(EC_PUB), oid(P256)]), vec![0, 4], ECDSA_SHA256);
        for n in 0..good.len() {
            let _ = parse(&good[..n]);
        }
        for b in [
            &[][..],
            &[0x30, 0x84, 0xff, 0xff, 0xff, 0xff],
            &[0x30, 0x85, 1, 1, 1, 1, 1],
            &[0x06, 0x01, 0xff],
        ] {
            assert!(parse(b).is_none());
        }
        assert_eq!(
            oid_string(&[0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f, 0x2a]),
            None
        );
    }
}
