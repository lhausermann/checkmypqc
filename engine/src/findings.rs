//! Findings: what to fix, with stable identifiers.
//!
//! A finding is derived from the classification and, for certificates, from the chain the server sent,
//! so it is as deterministic as the verdict and is recomputed whenever an observation is classified. Identifiers are part of the public interface
//! (result cards, exports, share links, the CLI's CI gate): never rename or reuse one. Retire an
//! identifier by no longer emitting it, and add new ones at the end of `CATALOG`.

use crate::cert::CertInfo;
use crate::classify::{Classification, Verdict};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    /// Clients do not get post-quantum key exchange (or only a pre-standard one), a browser has
    /// announced that it will refuse the certificate chain, or the US government advises an accelerated
    /// migration away from the server's key (joint statement of 30 December 2026).
    High,
    /// Post-quantum works, but some ordinary clients are refused or affected.
    Medium,
    /// Hardening for the transition: nothing is broken.
    Low,
    /// Worth knowing; no action needed.
    Info,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Finding {
    pub id: &'static str,
    pub severity: Severity,
}

/// Every identifier the engine can emit, with its severity.
pub const CATALOG: &[Finding] = &[
    f("CMP-TLS-KX-CLASSICAL", Severity::High),
    f("CMP-TLS-NO-TLS13", Severity::High),
    f("CMP-TLS-KX-DRAFT-ONLY", Severity::High),
    f("CMP-TLS-KX-NOT-PREFERRED", Severity::High),
    f("CMP-TLS-KX-BROWSER-REFUSED", Severity::Medium),
    f("CMP-TLS-KX-DRAFT-ENABLED", Severity::Low),
    f("CMP-TLS-TLS12-ACCEPTED", Severity::Low),
    f("CMP-TLS-KX-NOT-COMPLETED", Severity::Info),
    f("CMP-SSH-KX-CLASSICAL", Severity::High),
    f("CMP-SSH-KX-DRAFT-ONLY", Severity::High),
    f("CMP-SSH-KX-NO-MLKEM", Severity::Low),
    f("CMP-SSH-KX-UNRECOGNISED", Severity::Info),
    // Chrome intends to stop trusting CA keys using ECDSA P-256 on 15 March 2027
    // (https://blog.google/security/keeping-https-connections-safe-in-chrome/, 3 December 2026).
    f("CMP-TLS-CERT-CA-P256", Severity::High),
    f("CMP-TLS-CERT-CA-P256-LIKELY", Severity::Medium),
    // Raised from Low: the US government's joint statement of 30 December 2026 lists ECDSA P-256 and
    // Ed25519 among the algorithms to migrate away from on an accelerated timeline.
    f("CMP-TLS-CERT-LEAF-P256", Severity::High),
    f("CMP-TLS-CERT-LEAF-ED25519", Severity::High),
    f("CMP-TLS-CERT-LEAF-RSA-UNDER-3072", Severity::Low),
    f("CMP-SSH-HOSTKEY-EC", Severity::High),
    f("CMP-SSH-HOSTKEY-DSA", Severity::High),
    f("CMP-SSH-KX-WEAK-DH", Severity::High),
];

const fn f(id: &'static str, severity: Severity) -> Finding {
    Finding { id, severity }
}

fn get(id: &str) -> Finding {
    *CATALOG
        .iter()
        .find(|x| x.id == id)
        .expect("finding id is in CATALOG")
}

/// Findings for a TLS classification, most severe first.
pub fn tls(c: &Classification, chain: Option<&[CertInfo]>) -> Vec<Finding> {
    let mut v = Vec::new();
    match c.reason.as_str() {
        "classical_only" => v.push(get("CMP-TLS-KX-CLASSICAL")),
        "tls13_unavailable" => v.push(get("CMP-TLS-NO-TLS13")),
        "pq_not_preferred" => v.push(get("CMP-TLS-KX-NOT-PREFERRED")),
        "browser_refused" => v.push(get("CMP-TLS-KX-BROWSER-REFUSED")),
        "pq_group_accepted" => v.push(get("CMP-TLS-KX-NOT-COMPLETED")),
        _ => {}
    }
    if c.verdict == Verdict::Experimental {
        v.push(get("CMP-TLS-KX-DRAFT-ONLY"));
    } else if matches!(c.verdict, Verdict::PqcUsed | Verdict::PqcSupported)
        && !c.draft_algorithms.is_empty()
    {
        v.push(get("CMP-TLS-KX-DRAFT-ENABLED"));
    }
    // A server without TLS 1.3 is already reported above; TLS 1.2 is then the whole problem.
    if c.tls12_accepted == Some(true) && c.reason != "tls13_unavailable" {
        v.push(get("CMP-TLS-TLS12-ACCEPTED"));
    }
    // Key exchange first, then certificates, within the same severity (the sort is stable).
    v.extend(certificates(chain.unwrap_or_default()));
    v.sort_by_key(|x| x.severity);
    v
}

const P256: &str = "ECDSA P-256";

/// Certificate findings from the chain as sent, server certificate first.
///
/// - A CA certificate the server sent (any after the first) with a P-256 key: certain.
/// - Otherwise, when the last certificate sent is not a root and is signed with ECDSA-SHA256, the CA
///   above it, which the server did not send, almost always has a P-256 key: likely, not certain.
/// - The server's own P-256 key is not distrusted, but Chrome encourages moving away from it.
pub fn certificates(chain: &[CertInfo]) -> Vec<Finding> {
    let mut v = Vec::new();
    let Some((leaf, cas)) = chain.split_first() else {
        return v;
    };
    let last = chain.last().unwrap_or(leaf);
    if cas.iter().any(|c| c.key == P256) {
        v.push(get("CMP-TLS-CERT-CA-P256"));
    } else if !last.self_signed && last.signature == "ECDSA with SHA-256" {
        v.push(get("CMP-TLS-CERT-CA-P256-LIKELY"));
    }
    if leaf.key == P256 {
        v.push(get("CMP-TLS-CERT-LEAF-P256"));
    } else if leaf.key == "Ed25519" {
        v.push(get("CMP-TLS-CERT-LEAF-ED25519"));
    } else if rsa_bits(&leaf.key).is_some_and(|b| b < 3072) {
        v.push(get("CMP-TLS-CERT-LEAF-RSA-UNDER-3072"));
    }
    v
}

/// The modulus size of an "RSA <bits>" key description.
fn rsa_bits(key: &str) -> Option<u32> {
    key.strip_prefix("RSA ")?.parse().ok()
}

/// SSH host key types with a post-quantum signature (ML-DSA or SLH-DSA, alone or in a hybrid),
/// such as ssh-mldsa44-ed25519.
pub fn pq_host_keys(offered: &[String]) -> Vec<String> {
    offered
        .iter()
        .filter(|k| {
            let k = k.to_ascii_lowercase();
            k.contains("mldsa") || k.contains("slhdsa")
        })
        .cloned()
        .collect()
}

/// SSH host key types on elliptic curves the US government advises leaving (Ed25519, P-256),
/// certificate and security-key variants included.
fn weak_host_key(name: &str) -> bool {
    let n = name.strip_prefix("sk-").unwrap_or(name);
    n.starts_with("ssh-ed25519") || n.starts_with("ecdsa-sha2-nistp256")
}

/// Findings from the host key types the server offers. Current OpenSSH clients pick Ed25519, then
/// ECDSA P-256, first, so offering one is enough for clients to use it. When the server's list is
/// unknown, the key it signed our exchange with stands in.
pub fn ssh_host_keys(offered: &[String], exchanged: Option<&str>) -> Vec<Finding> {
    let weak = if offered.is_empty() {
        exchanged.is_some_and(weak_host_key)
    } else {
        offered.iter().any(|k| weak_host_key(k))
    };
    if weak {
        vec![get("CMP-SSH-HOSTKEY-EC")]
    } else {
        vec![]
    }
}

/// Legacy algorithms the US government's statement of 30 December 2026 asks to mitigate
/// immediately, as an SSH server offers them: DSA host keys (ssh-dss) and 1024-bit finite-field
/// Diffie-Hellman (diffie-hellman-group1-sha1, which NIST disallows: prime under 2048 bits).
pub fn ssh_legacy(kex: &[String], host_keys: &[String]) -> Vec<Finding> {
    let mut v = Vec::new();
    if host_keys.iter().any(|k| k.starts_with("ssh-dss")) {
        v.push(get("CMP-SSH-HOSTKEY-DSA"));
    }
    if kex.iter().any(|k| k == "diffie-hellman-group1-sha1") {
        v.push(get("CMP-SSH-KX-WEAK-DH"));
    }
    v
}

/// Findings for an SSH classification, most severe first.
pub fn ssh(c: &Classification) -> Vec<Finding> {
    let mut v = Vec::new();
    match (c.verdict, c.reason.as_str()) {
        (Verdict::Classical, _) => v.push(get("CMP-SSH-KX-CLASSICAL")),
        (Verdict::Experimental, _) => v.push(get("CMP-SSH-KX-DRAFT-ONLY")),
        (_, "unrecognised_algorithm") => v.push(get("CMP-SSH-KX-UNRECOGNISED")),
        (Verdict::PqcSupported | Verdict::PqcUsed, _)
            if !c.pq_algorithms.iter().any(|a| a.starts_with("mlkem")) =>
        {
            v.push(get("CMP-SSH-KX-NO-MLKEM"))
        }
        _ => {}
    }
    v
}

#[cfg(test)]
mod host_key_tests {
    use super::*;

    fn ids(v: Vec<Finding>) -> Vec<&'static str> {
        v.into_iter().map(|f| f.id).collect()
    }

    #[test]
    fn ec_host_keys_are_reported() {
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert_eq!(
            ids(ssh_host_keys(&s(&["rsa-sha2-512", "ssh-ed25519"]), None)),
            ["CMP-SSH-HOSTKEY-EC"]
        );
        assert_eq!(
            ids(ssh_host_keys(&s(&["ecdsa-sha2-nistp256"]), None)),
            ["CMP-SSH-HOSTKEY-EC"]
        );
        assert_eq!(
            ids(ssh_host_keys(&s(&["sk-ssh-ed25519@openssh.com"]), None)),
            ["CMP-SSH-HOSTKEY-EC"]
        );
        assert!(ssh_host_keys(&s(&["ecdsa-sha2-nistp384", "rsa-sha2-512"]), None).is_empty());
        // Without the list, the key the server signed with.
        assert_eq!(
            ids(ssh_host_keys(&[], Some("ssh-ed25519"))),
            ["CMP-SSH-HOSTKEY-EC"]
        );
        assert!(ssh_host_keys(&[], Some("ssh-rsa (rsa-sha2-512)")).is_empty());
        assert!(ssh_host_keys(&[], None).is_empty());
    }

    #[test]
    fn legacy_ssh_algorithms() {
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert_eq!(
            ids(ssh_legacy(
                &s(&["curve25519-sha256", "diffie-hellman-group1-sha1"]),
                &s(&["ssh-rsa", "ssh-dss"])
            )),
            ["CMP-SSH-HOSTKEY-DSA", "CMP-SSH-KX-WEAK-DH"]
        );
        assert!(ssh_legacy(
            &s(&["diffie-hellman-group14-sha256"]),
            &s(&["rsa-sha2-512"])
        )
        .is_empty());
    }

    #[test]
    fn pq_host_keys_are_listed() {
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert_eq!(
            pq_host_keys(&s(&["ssh-mldsa44-ed25519", "ssh-ed25519", "rsa-sha2-512"])),
            ["ssh-mldsa44-ed25519"]
        );
        assert!(pq_host_keys(&s(&["ssh-ed25519"])).is_empty());
        // A hybrid host key is not an Ed25519 key.
        assert!(ssh_host_keys(&s(&["ssh-mldsa44-ed25519", "rsa-sha2-512"]), None).is_empty());
    }

    #[test]
    fn rsa_leaf_size() {
        let cert = |key: &str| CertInfo {
            key: key.into(),
            signature: "RSA PKCS#1 with SHA-256".into(),
            self_signed: false,
            pq: Some(false),
        };
        let ids_of = |k: &str| ids(certificates(&[cert(k), cert("RSA 4096")]));
        assert_eq!(ids_of("RSA 2048"), ["CMP-TLS-CERT-LEAF-RSA-UNDER-3072"]);
        assert!(ids_of("RSA 3072").is_empty());
        assert!(ids_of("RSA 4096").is_empty());
    }

    #[test]
    fn server_key_severities() {
        assert_eq!(get("CMP-TLS-CERT-LEAF-P256").severity, Severity::High);
        assert_eq!(get("CMP-TLS-CERT-LEAF-ED25519").severity, Severity::High);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cert(key: &str, signature: &str, self_signed: bool) -> CertInfo {
        CertInfo {
            key: key.into(),
            signature: signature.into(),
            pq: Some(false),
            self_signed,
        }
    }
    fn cert_ids(chain: &[CertInfo]) -> Vec<&'static str> {
        certificates(chain).iter().map(|f| f.id).collect()
    }

    #[test]
    fn p256_certificate_authorities() {
        const S256: &str = "ECDSA with SHA-256";
        const S384: &str = "ECDSA with SHA-384";
        const RSA: &str = "RSA PKCS#1 with SHA-256";
        // Google Trust Services WE1 shape: a P-256 intermediate, cross-signed root sent.
        let gts = [
            cert(P256, S256, false),
            cert(P256, S384, false),
            cert("ECDSA P-384", RSA, false),
        ];
        assert_eq!(
            cert_ids(&gts),
            ["CMP-TLS-CERT-CA-P256", "CMP-TLS-CERT-LEAF-P256"]
        );
        // P-384 intermediate: only the server key.
        let p384 = [cert(P256, S384, false), cert("ECDSA P-384", S384, false)];
        assert_eq!(cert_ids(&p384), ["CMP-TLS-CERT-LEAF-P256"]);
        // RSA all the way: nothing.
        let rsa = [cert("RSA 3072", RSA, false), cert("RSA 3072", RSA, false)];
        assert!(cert_ids(&rsa).is_empty());
        // The last certificate sent is signed with ECDSA-SHA256 by a CA that was not sent.
        let hidden = [
            cert("RSA 3072", S384, false),
            cert("ECDSA P-384", S256, false),
        ];
        assert_eq!(cert_ids(&hidden), ["CMP-TLS-CERT-CA-P256-LIKELY"]);
        // ... but not when that certificate is a root: its own key is known (P-384 here).
        let root = [
            cert("RSA 3072", S384, false),
            cert("ECDSA P-384", S256, true),
        ];
        assert!(cert_ids(&root).is_empty());
        // A sent P-256 root counts as a CA.
        let p256_root = [cert("RSA 3072", S256, false), cert(P256, S256, true)];
        assert_eq!(cert_ids(&p256_root), ["CMP-TLS-CERT-CA-P256"]);
        assert!(cert_ids(&[]).is_empty());
    }

    #[test]
    fn catalog_ids_are_unique_and_well_formed() {
        for (i, a) in CATALOG.iter().enumerate() {
            assert!(a.id.starts_with("CMP-") && a.id.len() <= 40, "{}", a.id);
            assert!(a
                .id
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'-'));
            assert!(CATALOG[i + 1..].iter().all(|b| b.id != a.id), "{}", a.id);
        }
    }
}
