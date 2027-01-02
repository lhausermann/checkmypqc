//! Deterministic classifier (PRD §10). Pure function of the observation.

use crate::findings::{self, Finding};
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
    /// Group the server selected (ServerHello or HelloRetryRequest). Needed for the browser-like probe.
    #[serde(default)]
    pub selected_group: Option<String>,
    /// Certificates the server sent, server first (see `cert`). Read for the certificate findings.
    #[serde(default)]
    pub certificate_chain: Option<Vec<crate::cert::CertInfo>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SshInput {
    pub result: String,
    #[serde(default)]
    pub kex_algorithms: Vec<String>,
    #[serde(default)]
    pub host_key_algorithms: Vec<String>,
    #[serde(default)]
    pub exchange_host_key: Option<String>,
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
    /// TLS: the group a browser-like client negotiated (the browser-like probe), when known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub browser_group: Option<String>,
    /// TLS: whether a TLS 1.2-only client is still accepted (classical fallback), when tested.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tls12_accepted: Option<bool>,
    /// TLS: whether the server accepts a CNSA 2.0 key exchange (ML-KEM-1024, alone or in
    /// SecP384r1MLKEM1024), when the single-group probes give a clear answer.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cnsa2_accepted: Option<bool>,
    /// TLS: the CNSA 2.0 group the server accepted, hybrid first.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cnsa2_group: Option<String>,
    /// SSH: post-quantum host key types the server offers (ML-DSA or SLH-DSA, hybrids included).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ssh_pq_host_keys: Vec<String>,
    /// What to fix, most severe first, with stable identifiers (see `findings`).
    pub findings: Vec<Finding>,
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
            browser_group: None,
            cnsa2_accepted: None,
            cnsa2_group: None,
            ssh_pq_host_keys: vec![],
            tls12_accepted: None,
            findings: vec![],
        }
    }
}

const PQ_HINTS: &[&str] = &[
    "mlkem", "kyber", "ntru", "sntrup", "frodo", "bike", "hqc", "mceliece", "pq",
];

pub fn classify(obs: &ObservationInput) -> Classification {
    match obs {
        ObservationInput::Tls { probes, error } => {
            let mut c = classify_tls(probes, error.as_deref());
            c.findings = findings::tls(&c, browser_chain(probes));
            c
        }
        ObservationInput::Ssh { ssh, error } => {
            let mut c = classify_ssh(ssh.as_ref(), error.as_deref());
            c.findings = findings::ssh(&c);
            if let Some(s) = ssh {
                c.ssh_pq_host_keys = findings::pq_host_keys(&s.host_key_algorithms);
                c.findings.extend(findings::ssh_legacy(
                    &s.kex_algorithms,
                    &s.host_key_algorithms,
                ));
                c.findings.extend(findings::ssh_host_keys(
                    &s.host_key_algorithms,
                    s.exchange_host_key.as_deref(),
                ));
                c.findings.sort_by_key(|f| f.severity);
            }
            c
        }
    }
}

/// The certificates a browser would see: from the browser-like probe, else from any probe that got them.
fn browser_chain(probes: &[TlsProbeInput]) -> Option<&[crate::cert::CertInfo]> {
    let has = |p: &&TlsProbeInput| p.certificate_chain.as_ref().is_some_and(|c| !c.is_empty());
    probes
        .iter()
        .filter(has)
        .find(|p| p.group == "modern")
        .or_else(|| probes.iter().find(has))
        .and_then(|p| p.certificate_chain.as_deref())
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
    let mut pq_completed = pick(Contribution::Pqc, &["completed"]);
    let pq_retry = pick(Contribution::Pqc, &["retry"]);
    let draft = pick(Contribution::Experimental, &["completed", "retry"]);
    let mut classical_ok = pick(Contribution::Classical, &["completed"]);

    // The browser-like probe: what a visitor's browser negotiates. A retry to a listed group counts,
    // because a browser would answer it and continue with that group.
    let modern = probes.iter().find(|p| p.group == crate::tls::MODERN);
    let browser_group = modern
        .filter(|m| matches!(m.result.as_str(), "completed" | "retry"))
        .and_then(|m| m.selected_group.clone());
    let browser = browser_group
        .as_deref()
        .and_then(registry::tls_by_id)
        .map(|g| g.verdict);
    let browser_refused = modern.is_some_and(|m| m.result == "rejected");
    if let (Some(g), Some(m)) = (&browser_group, modern) {
        if m.result == "completed" {
            match browser {
                Some(Contribution::Pqc) if !pq_completed.contains(g) => {
                    pq_completed.push(g.clone())
                }
                Some(Contribution::Classical) if !classical_ok.contains(g) => {
                    classical_ok.push(g.clone())
                }
                _ => {}
            }
        }
    }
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
        // PQ completed when offered alone. Whether visitors get it depends on the browser-like probe.
        let (verdict, reason) = if browser == Some(Contribution::Classical) {
            (Verdict::PqcSupported, "pq_not_preferred")
        } else if browser_refused {
            (Verdict::PqcUsed, "browser_refused")
        } else {
            (Verdict::PqcUsed, "pq_exchange_completed")
        };
        let mut c = Classification::new(verdict, reason, Some(EvidenceLevel::Completed));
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
    c.browser_group = browser_group;
    c.tls12_accepted = probes
        .iter()
        .find(|p| p.group == crate::tls::TLS12)
        .and_then(|p| match p.result.as_str() {
            "accepted" => Some(true),
            "rejected" => Some(false),
            _ => None,
        });
    // CNSA 2.0: ML-KEM-1024, hybrid with P-384 first. Accepted if either completed (or the server asked
    // for it in a HelloRetryRequest); refused only when every such probe got a definite no.
    let cnsa: Vec<_> = CNSA2_GROUPS
        .iter()
        .filter_map(|g| probes.iter().find(|p| p.group == *g))
        .collect();
    if let Some(p) = cnsa
        .iter()
        .find(|p| matches!(p.result.as_str(), "completed" | "retry"))
    {
        c.cnsa2_accepted = Some(true);
        c.cnsa2_group = Some(p.group.clone());
    } else if !cnsa.is_empty()
        && cnsa
            .iter()
            .all(|p| matches!(p.result.as_str(), "rejected" | "not_tls13"))
    {
        c.cnsa2_accepted = Some(false);
    }
    c
}

const CNSA2_GROUPS: &[&str] = &["SecP384r1MLKEM1024", "MLKEM1024"];

fn classify_ssh(ssh: Option<&SshInput>, error: Option<&str>) -> Classification {
    let Some(ssh) = ssh else {
        return Classification::new(Verdict::Unknown, error.unwrap_or("no_data"), None);
    };
    let exchanged = ssh.result == "exchanged";
    if ssh.result != "advertised" && !exchanged {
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
    let mut c = if !pq.is_empty() && exchanged {
        // The server answered our mlkem768x25519-sha256 exchange with a well-formed reply.
        Classification::new(
            Verdict::PqcSupported,
            "pq_kex_answered",
            Some(EvidenceLevel::Capability),
        )
    } else if !pq.is_empty() {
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
                    selected_group: None,
                    certificate_chain: None,
                })
                .collect(),
            error: None,
        })
    }

    /// Probes with the selected group, as the browser-like probe reports it.
    fn tls_sel(probes: &[(&str, &str, Option<&str>)]) -> Classification {
        classify(&ObservationInput::Tls {
            probes: probes
                .iter()
                .map(|(g, r, sel)| TlsProbeInput {
                    group: g.to_string(),
                    result: r.to_string(),
                    selected_group: sel.map(str::to_string),
                    certificate_chain: None,
                })
                .collect(),
            error: None,
        })
    }

    #[test]
    fn browser_gets_classical_although_hybrid_works_alone() {
        // Benchmark H1: the server accepts X25519MLKEM768 alone but prefers X25519.
        let c = tls_sel(&[
            ("modern", "completed", Some("x25519")),
            ("X25519MLKEM768", "completed", Some("X25519MLKEM768")),
            ("x25519", "completed", Some("x25519")),
        ]);
        assert_eq!(c.verdict, Verdict::PqcSupported);
        assert_eq!(c.reason, "pq_not_preferred");
        assert_eq!(c.browser_group.as_deref(), Some("x25519"));
        // A HelloRetryRequest towards P-384 also means the browser ends up classical.
        let c = tls_sel(&[
            ("modern", "retry", Some("secp384r1")),
            ("X25519MLKEM768", "completed", None),
        ]);
        assert_eq!(c.reason, "pq_not_preferred");
    }

    #[test]
    fn browser_gets_pq() {
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("X25519MLKEM768", "completed", None),
            ("x25519", "completed", None),
        ]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.reason, "pq_exchange_completed");
        assert_eq!(c.browser_group.as_deref(), Some("X25519MLKEM768"));
    }

    #[test]
    fn browser_probe_counts_when_the_single_probe_failed() {
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("x25519", "rejected", None),
        ]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.pq_algorithms, vec!["X25519MLKEM768".to_string()]);
    }

    #[test]
    fn pq_only_server_refusing_browsers() {
        // Pure ML-KEM or CNSA-style servers: PQ completes alone, browser-like offers are refused.
        let c = tls_sel(&[
            ("modern", "rejected", None),
            ("MLKEM768", "completed", Some("MLKEM768")),
            ("X25519MLKEM768", "rejected", None),
            ("x25519", "rejected", None),
        ]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.reason, "browser_refused");
    }

    #[test]
    fn tls12_fallback_is_reported_separately_from_the_verdict() {
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("X25519MLKEM768", "completed", None),
            ("tls12", "accepted", None),
        ]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.tls12_accepted, Some(true));
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("tls12", "rejected", None),
        ]);
        assert_eq!(c.tls12_accepted, Some(false));
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("tls12", "malformed", None),
        ]);
        assert_eq!(c.tls12_accepted, None);
    }

    #[test]
    fn stored_observations_without_browser_probe_keep_their_verdict() {
        let c = tls(&[("X25519MLKEM768", "completed"), ("x25519", "completed")]);
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(c.reason, "pq_exchange_completed");
        assert_eq!(c.browser_group, None);
    }

    #[test]
    fn answered_ssh_exchange_is_capability_not_used() {
        let c = classify(&ObservationInput::Ssh {
            ssh: Some(SshInput {
                result: "exchanged".into(),
                kex_algorithms: vec!["mlkem768x25519-sha256".into(), "curve25519-sha256".into()],
                host_key_algorithms: vec![],
                exchange_host_key: None,
            }),
            error: None,
        });
        assert_eq!(c.verdict, Verdict::PqcSupported);
        assert_eq!(c.reason, "pq_kex_answered");
        assert_eq!(c.evidence_level, Some(EvidenceLevel::Capability));
    }

    #[test]
    fn rfc10042_ssh_names_are_pqc() {
        assert_eq!(
            ssh(&["mlkem768nistp256-sha256", "curve25519-sha256"]).verdict,
            Verdict::PqcSupported
        );
        assert_eq!(
            ssh(&["mlkem1024nistp384-sha384"]).verdict,
            Verdict::PqcSupported
        );
    }

    fn ssh(kex: &[&str]) -> Classification {
        classify(&ObservationInput::Ssh {
            ssh: Some(SshInput {
                result: "advertised".into(),
                kex_algorithms: kex.iter().map(|s| s.to_string()).collect(),
                host_key_algorithms: vec![],
                exchange_host_key: None,
            }),
            error: None,
        })
    }

    #[test]
    fn cnsa2_acceptance() {
        let c = tls(&[
            ("X25519MLKEM768", "completed"),
            ("SecP384r1MLKEM1024", "completed"),
            ("MLKEM1024", "rejected"),
        ]);
        assert_eq!(
            (c.cnsa2_accepted, c.cnsa2_group.as_deref()),
            (Some(true), Some("SecP384r1MLKEM1024"))
        );
        let c = tls(&[
            ("X25519MLKEM768", "completed"),
            ("SecP384r1MLKEM1024", "rejected"),
            ("MLKEM1024", "retry"),
        ]);
        assert_eq!(
            (c.cnsa2_accepted, c.cnsa2_group.as_deref()),
            (Some(true), Some("MLKEM1024"))
        );
        let c = tls(&[
            ("X25519MLKEM768", "completed"),
            ("SecP384r1MLKEM1024", "rejected"),
            ("MLKEM1024", "rejected"),
        ]);
        assert_eq!((c.cnsa2_accepted, c.cnsa2_group), (Some(false), None));
        // A timeout is not a no.
        let c = tls(&[
            ("X25519MLKEM768", "completed"),
            ("SecP384r1MLKEM1024", "rejected"),
            ("MLKEM1024", "timeout"),
        ]);
        assert_eq!(c.cnsa2_accepted, None);
        let c = tls(&[("X25519MLKEM768", "completed")]);
        assert_eq!(c.cnsa2_accepted, None);
    }

    #[test]
    fn ssh_host_key_finding_is_added() {
        let c = classify(&ObservationInput::Ssh {
            ssh: Some(SshInput {
                result: "advertised".into(),
                kex_algorithms: vec!["mlkem768x25519-sha256".into()],
                host_key_algorithms: vec!["rsa-sha2-512".into(), "ssh-ed25519".into()],
                exchange_host_key: None,
            }),
            error: None,
        });
        assert_eq!(
            c.findings.iter().map(|f| f.id).collect::<Vec<_>>(),
            ["CMP-SSH-HOSTKEY-EC"]
        );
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

    fn ids(c: &Classification) -> Vec<&'static str> {
        c.findings.iter().map(|f| f.id).collect()
    }

    #[test]
    fn findings_follow_the_verdict() {
        // Hybrid first, TLS 1.2 kept: only the transition note.
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("X25519MLKEM768", "completed", Some("X25519MLKEM768")),
            ("x25519", "completed", Some("x25519")),
            ("tls12", "accepted", None),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-TLS12-ACCEPTED"]);
        // Prefers X25519: the high finding comes first.
        let c = tls_sel(&[
            ("modern", "completed", Some("x25519")),
            ("X25519MLKEM768", "completed", Some("X25519MLKEM768")),
            ("tls12", "accepted", None),
        ]);
        assert_eq!(
            ids(&c),
            ["CMP-TLS-KX-NOT-PREFERRED", "CMP-TLS-TLS12-ACCEPTED"]
        );
        // Post-quantum only and TLS 1.3 only: nothing to fix.
        let c = tls_sel(&[
            ("modern", "completed", Some("X25519MLKEM768")),
            ("X25519MLKEM768", "completed", Some("X25519MLKEM768")),
            ("x25519", "rejected", None),
            ("tls12", "rejected", None),
        ]);
        assert!(c.findings.is_empty());
        // CNSA 2.0 style: browsers refused.
        let c = tls_sel(&[
            ("modern", "rejected", None),
            (
                "SecP384r1MLKEM1024",
                "completed",
                Some("SecP384r1MLKEM1024"),
            ),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-KX-BROWSER-REFUSED"]);
        // Classical.
        let c = tls(&[
            ("X25519MLKEM768", "rejected"),
            ("x25519", "completed"),
            ("tls12", "accepted"),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-KX-CLASSICAL", "CMP-TLS-TLS12-ACCEPTED"]);
        // TLS 1.2 only: one finding, not two.
        let c = tls(&[
            ("X25519MLKEM768", "not_tls13"),
            ("x25519", "not_tls13"),
            ("tls12", "accepted"),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-NO-TLS13"]);
        // Draft Kyber still accepted next to the standard group.
        let c = tls(&[
            ("X25519MLKEM768", "completed"),
            ("X25519Kyber768Draft00", "retry"),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-KX-DRAFT-ENABLED"]);
        // Draft only.
        let c = tls(&[
            ("X25519MLKEM768", "rejected"),
            ("X25519Kyber768Draft00", "retry"),
            ("x25519", "completed"),
        ]);
        assert_eq!(ids(&c), ["CMP-TLS-KX-DRAFT-ONLY"]);
        // Could not check: no findings, the verdict says it.
        let c = tls(&[("X25519MLKEM768", "malformed")]);
        assert!(c.findings.is_empty());
    }

    #[test]
    fn certificate_findings_use_the_browser_probe_chain() {
        let cert = |key: &str| crate::cert::CertInfo {
            key: key.into(),
            signature: "ECDSA with SHA-384".into(),
            pq: Some(false),
            self_signed: false,
        };
        let probe = |g: &str, chain: Vec<crate::cert::CertInfo>| TlsProbeInput {
            group: g.into(),
            result: "completed".into(),
            selected_group: Some("X25519MLKEM768".into()),
            certificate_chain: Some(chain),
        };
        // The browser-like probe got an RSA server key under a P-256 CA; another probe saw another chain.
        let c = classify(&ObservationInput::Tls {
            probes: vec![
                probe(
                    "X25519MLKEM768",
                    vec![cert("ECDSA P-384"), cert("ECDSA P-384")],
                ),
                probe("modern", vec![cert("RSA 3072"), cert("ECDSA P-256")]),
            ],
            error: None,
        });
        assert_eq!(c.verdict, Verdict::PqcUsed);
        assert_eq!(ids(&c), ["CMP-TLS-CERT-CA-P256"]);
        // The chain arrives as JSON from every host.
        let obs: ObservationInput = serde_json::from_str(
            r#"{"protocol":"tls","probes":[{"group":"modern","result":"completed","selected_group":"X25519MLKEM768",
            "certificate_chain":[{"key":"ECDSA P-256","signature":"ECDSA with SHA-384","pq":false},
            {"key":"ECDSA P-384","signature":"ECDSA with SHA-384","pq":false}]}]}"#,
        )
        .unwrap();
        assert_eq!(ids(&classify(&obs)), ["CMP-TLS-CERT-LEAF-P256"]);
    }

    #[test]
    fn ssh_findings() {
        assert!(ssh(&["mlkem768x25519-sha256", "curve25519-sha256"])
            .findings
            .is_empty());
        assert_eq!(
            ids(&ssh(&["sntrup761x25519-sha512", "curve25519-sha256"])),
            ["CMP-SSH-KX-NO-MLKEM"]
        );
        assert_eq!(ids(&ssh(&["curve25519-sha256"])), ["CMP-SSH-KX-CLASSICAL"]);
        assert_eq!(
            ids(&ssh(&[
                "sntrup4591761x25519-sha512@tinyssh.org",
                "curve25519-sha256"
            ])),
            ["CMP-SSH-KX-DRAFT-ONLY"]
        );
        assert_eq!(ids(&ssh(&["x-mlkem9000-foo"])), ["CMP-SSH-KX-UNRECOGNISED"]);
    }
}
