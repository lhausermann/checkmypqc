//! Deterministic classifier (PRD §10). Pure function of the observation.

use crate::registry::{self, Contribution};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    /// A completed PQ/hybrid key exchange was observed.
    PqcUsed,
    /// The server accepts or advertises a current PQ/hybrid algorithm.
    PqcSupported,
    /// Valid evidence shows only classical key exchange within tested scope.
    Classical,
    /// Only draft / pre-standard PQ algorithms were seen.
    Experimental,
    /// Nothing reliable could be concluded.
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EvidenceLevel {
    Imported,
    Advertised,
    Capability,
    Completed,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TlsProbeInput {
    pub group: String,
    pub result: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SshInput {
    pub result: String,
    #[serde(default)]
    pub kex_algorithms: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "protocol", rename_all = "lowercase")]
pub enum ObservationInput {
    Tls {
        #[serde(default)]
        probes: Vec<TlsProbeInput>,
        #[serde(default)]
        error: Option<String>,
    },
    Ssh {
        #[serde(default)]
        ssh: Option<SshInput>,
        #[serde(default)]
        error: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Classification {
    pub verdict: Verdict,
    /// Stable machine code; the UI maps it to a translated sentence.
    pub reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_level: Option<EvidenceLevel>,
    pub pq_algorithms: Vec<String>,
    pub draft_algorithms: Vec<String>,
    pub classical_algorithms: Vec<String>,
    pub unrecognised_algorithms: Vec<String>,
}

impl Classification {
    fn new(verdict: Verdict, reason: &str, level: Option<EvidenceLevel>) -> Self {
        Self {
            verdict,
            reason: reason.into(),
            evidence_level: level,
            pq_algorithms: vec![],
            draft_algorithms: vec![],
            classical_algorithms: vec![],
            unrecognised_algorithms: vec![],
        }
    }
}

const PQ_HINTS: &[&str] = &[
    "mlkem", "kyber", "ntru", "sntrup", "frodo", "bike", "hqc", "mceliece", "pq",
];

pub fn classify(obs: &ObservationInput) -> Classification {
    match obs {
        ObservationInput::Tls { probes, error } => classify_tls(probes, error.as_deref()),
        ObservationInput::Ssh { ssh, error } => classify_ssh(ssh.as_ref(), error.as_deref()),
    }
}

fn classify_tls(probes: &[TlsProbeInput], error: Option<&str>) -> Classification {
    if probes.is_empty() {
        return Classification::new(Verdict::Unknown, error.unwrap_or("no_data"), None);
    }
    let contrib = |p: &TlsProbeInput| registry::tls_by_id(&p.group).map(|g| g.verdict);
    let pick = |c: Contribution, results: &[&str]| -> Vec<String> {
        probes
            .iter()
            .filter(|p| contrib(p) == Some(c) && results.contains(&p.result.as_str()))
            .map(|p| p.group.clone())
            .collect()
    };
    let pq_completed = pick(Contribution::Pqc, &["completed"]);
    let pq_retry = pick(Contribution::Pqc, &["retry"]);
    let draft = pick(Contribution::Experimental, &["completed", "retry"]);
    let classical_ok = pick(Contribution::Classical, &["completed"]);
    let pq_probes: Vec<_> = probes
        .iter()
        .filter(|p| contrib(p) == Some(Contribution::Pqc))
        .collect();
    let pq_all_definitive = !pq_probes.is_empty()
        && pq_probes
            .iter()
            .all(|p| matches!(p.result.as_str(), "rejected" | "not_tls13"));
    let any_not13 = probes.iter().any(|p| p.result == "not_tls13");

    let mut c = if !pq_completed.is_empty() {
        let mut c = Classification::new(
            Verdict::PqcUsed,
            "pq_exchange_completed",
            Some(EvidenceLevel::Completed),
        );
        c.pq_algorithms = pq_completed;
        c.pq_algorithms.extend(pq_retry);
        c
    } else if !pq_retry.is_empty() {
        let mut c = Classification::new(
            Verdict::PqcSupported,
            "pq_group_accepted",
            Some(EvidenceLevel::Capability),
        );
        c.pq_algorithms = pq_retry;
        c
    } else if !draft.is_empty() && pq_all_definitive {
        Classification::new(
            Verdict::Experimental,
            "draft_only",
            Some(EvidenceLevel::Capability),
        )
    } else if pq_all_definitive && !classical_ok.is_empty() {
        Classification::new(
            Verdict::Classical,
            "classical_only",
            Some(EvidenceLevel::Completed),
        )
    } else if any_not13 && classical_ok.is_empty() && pq_all_definitive {
        Classification::new(
            Verdict::Classical,
            "tls13_unavailable",
            Some(EvidenceLevel::Completed),
        )
    } else {
        Classification::new(
            Verdict::Unknown,
            error.unwrap_or("incomplete_evidence"),
            None,
        )
    };
    c.draft_algorithms = draft;
    c.classical_algorithms = classical_ok;
    c
}

fn classify_ssh(ssh: Option<&SshInput>, error: Option<&str>) -> Classification {
    let Some(ssh) = ssh else {
        return Classification::new(Verdict::Unknown, error.unwrap_or("no_data"), None);
    };
    if ssh.result != "advertised" {
        let reason = if ssh.result == "not_ssh" {
            "not_ssh"
        } else {
            "malformed"
        };
        return Classification::new(Verdict::Unknown, reason, None);
    }
    let (mut pq, mut draft, mut classical, mut unknown) = (vec![], vec![], vec![], vec![]);
    for name in &ssh.kex_algorithms {
        match registry::ssh_by_id(name).map(|k| k.verdict) {
            Some(Contribution::Pqc) => pq.push(name.clone()),
            Some(Contribution::Experimental) => draft.push(name.clone()),
            Some(Contribution::Classical) => classical.push(name.clone()),
            Some(Contribution::Ignore) => {}
            None => unknown.push(name.clone()),
        }
    }
    let unknown_maybe_pq = unknown.iter().any(|n| {
        let l = n.to_ascii_lowercase();
        PQ_HINTS.iter().any(|h| l.contains(h))
    });
    let mut c = if !pq.is_empty() {
        Classification::new(
            Verdict::PqcSupported,
            "pq_kex_advertised",
            Some(EvidenceLevel::Advertised),
        )
    } else if unknown_maybe_pq {
        Classification::new(
            Verdict::Unknown,
            "unrecognised_algorithm",
            Some(EvidenceLevel::Advertised),
        )
    } else if !draft.is_empty() {
        Classification::new(
            Verdict::Experimental,
            "draft_only",
            Some(EvidenceLevel::Advertised),
        )
    } else if !classical.is_empty() {
        Classification::new(
            Verdict::Classical,
            "classical_only",
            Some(EvidenceLevel::Advertised),
        )
    } else {
        Classification::new(
            Verdict::Unknown,
            "no_known_kex",
            Some(EvidenceLevel::Advertised),
        )
    };
    c.pq_algorithms = pq;
    c.draft_algorithms = draft;
    c.classical_algorithms = classical;
    c.unrecognised_algorithms = unknown;
    c
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tls(probes: &[(&str, &str)]) -> Classification {
        classify(&ObservationInput::Tls {
            probes: probes
                .iter()
                .map(|(g, r)| TlsProbeInput {
                    group: g.to_string(),
                    result: r.to_string(),
                })
                .collect(),
            error: None,
        })
    }

    fn ssh(kex: &[&str]) -> Classification {
        classify(&ObservationInput::Ssh {
            ssh: Some(SshInput {
                result: "advertised".into(),
                kex_algorithms: kex.iter().map(|s| s.to_string()).collect(),
            }),
            error: None,
        })
    }

    #[test]
    fn completed_hybrid_is_used() {
        let c = tls(&[("X25519MLKEM768", "completed"), ("x25519", "completed")]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.evidence_level, Some(EvidenceLevel::Completed));
    }

    #[test]
    fn retry_is_supported_not_used() {
        let c = tls(&[("X25519MLKEM768", "retry"), ("x25519", "completed")]);
        assert_eq!(c.verdict, Verdict::PqcSupported);
    }

    #[test]
    fn classical_only_requires_definitive_rejections() {
        let c = tls(&[
            ("X25519MLKEM768", "rejected"),
            ("SecP256r1MLKEM768", "rejected"),
            ("x25519", "completed"),
        ]);
        assert_eq!(c.verdict, Verdict::Classical);
        let c = tls(&[("X25519MLKEM768", "malformed"), ("x25519", "completed")]);
        assert_eq!(c.verdict, Verdict::Unknown);
    }

    #[test]
    fn draft_kyber_is_experimental_not_mlkem() {
        let c = tls(&[
            ("X25519MLKEM768", "rejected"),
            ("X25519Kyber768Draft00", "retry"),
            ("x25519", "completed"),
        ]);
        assert_eq!(c.verdict, Verdict::Experimental);
    }

    #[test]
    fn errors_are_unknown_never_classical() {
        let c = classify(&ObservationInput::Tls {
            probes: vec![],
            error: Some("timeout".into()),
        });
        assert_eq!(c.verdict, Verdict::Unknown);
        assert_eq!(c.reason, "timeout");
    }

    #[test]
    fn ssh_rules() {
        assert_eq!(
            ssh(&["mlkem768x25519-sha256", "curve25519-sha256"]).verdict,
            Verdict::PqcSupported
        );
        assert_eq!(
            ssh(&["curve25519-sha256", "ext-info-s"]).verdict,
            Verdict::Classical
        );
        assert_eq!(
            ssh(&[
                "sntrup4591761x25519-sha512@tinyssh.org",
                "curve25519-sha256"
            ])
            .verdict,
            Verdict::Experimental
        );
        assert_eq!(
            ssh(&["x-mlkem9000-foo", "curve25519-sha256"]).verdict,
            Verdict::Unknown
        );
        // Case matters: never guess.
        assert_eq!(ssh(&["MLKEM768X25519-SHA256"]).verdict, Verdict::Unknown);
    }
}
