//! Findings: what to fix, with stable identifiers.
//!
//! A finding is derived from a classification only, so it is as deterministic as the verdict and is
//! recomputed whenever an observation is classified. Identifiers are part of the public interface
//! (result cards, exports, share links, the CLI's CI gate): never rename or reuse one. Retire an
//! identifier by no longer emitting it, and add new ones at the end of `CATALOG`.

use crate::classify::{Classification, Verdict};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    /// Clients do not get post-quantum key exchange (or only a pre-standard one).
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
pub fn tls(c: &Classification) -> Vec<Finding> {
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
    v.sort_by_key(|x| x.severity);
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
mod tests {
    use super::*;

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
