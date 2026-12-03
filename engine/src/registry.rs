//! Versioned algorithm registry, embedded at build time.
//! The JSON file is the single source of truth for both the engine and the UI panel.

use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

pub const REGISTRY_JSON: &str = include_str!("../registry/registry.v1.json");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AlgType {
    Hybrid,
    Pq,
    Classical,
    Signal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Maturity {
    Current,
    Draft,
    Deprecated,
}

/// What a sighting of this identifier contributes to the verdict.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Contribution {
    Pqc,
    Experimental,
    Classical,
    Ignore,
}

/// How the TLS probe can test a group.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProbeKind {
    /// Full handshake up to a verified server Finished.
    Full,
    /// Offered without a key share; a HelloRetryRequest shows capability only.
    Retry,
    /// Listed for reference, not probed.
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TlsGroup {
    pub id: String,
    pub code: u16,
    #[serde(rename = "type")]
    pub kind: AlgType,
    pub maturity: Maturity,
    pub probe: ProbeKind,
    pub verdict: Contribution,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SshKex {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: AlgType,
    pub maturity: Maturity,
    pub verdict: Contribution,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Registry {
    pub version: String,
    pub updated: String,
    pub tls: Vec<TlsGroup>,
    pub ssh: Vec<SshKex>,
}

pub fn registry() -> &'static Registry {
    static R: OnceLock<Registry> = OnceLock::new();
    R.get_or_init(|| serde_json::from_str(REGISTRY_JSON).expect("embedded registry is valid"))
}

pub fn tls_by_code(code: u16) -> Option<&'static TlsGroup> {
    registry().tls.iter().find(|g| g.code == code)
}

pub fn tls_by_id(id: &str) -> Option<&'static TlsGroup> {
    registry().tls.iter().find(|g| g.id == id)
}

/// Exact, case-sensitive match: SSH names are case-sensitive and we never guess.
pub fn ssh_by_id(id: &str) -> Option<&'static SshKex> {
    registry().ssh.iter().find(|k| k.id == id)
}

/// Groups the live TLS probe should try, in order: PQ first, then the classical baseline.
pub fn tls_probe_plan() -> Vec<&'static TlsGroup> {
    let mut v: Vec<_> = registry()
        .tls
        .iter()
        .filter(|g| g.probe != ProbeKind::None)
        .collect();
    v.sort_by_key(|g| match (g.kind, g.maturity) {
        (AlgType::Hybrid, Maturity::Current) => 0,
        (AlgType::Pq, _) => 1,
        (AlgType::Hybrid, _) => 2,
        _ => 3,
    });
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_parses_and_ids_are_unique() {
        let r = registry();
        let mut ids: Vec<_> = r.tls.iter().map(|g| g.id.as_str()).collect();
        ids.extend(r.ssh.iter().map(|k| k.id.as_str()));
        let n = ids.len();
        ids.sort();
        ids.dedup();
        assert_eq!(n, ids.len());
        assert_eq!(tls_by_code(0x11EC).unwrap().id, "X25519MLKEM768");
    }

    #[test]
    fn kyber_draft_is_not_ml_kem() {
        let g = tls_by_id("X25519Kyber768Draft00").unwrap();
        assert_eq!(g.verdict, Contribution::Experimental);
    }
}
