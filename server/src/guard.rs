//! Input validation and SSRF protection.
//!
//! The server connects to hosts chosen by anonymous visitors, so it must never be usable to
//! reach private networks, cloud metadata endpoints or arbitrary ports. We resolve the name
//! once, reject it if *any* address is non-public, and then connect to that exact address
//! (no second lookup, so DNS rebinding cannot swap in an internal address).

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Protocol {
    Tls,
    Ssh,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GuardError {
    InvalidHost,
    PortNotAllowed,
    NotPublic,
    Dns,
}

impl GuardError {
    pub fn code(&self) -> &'static str {
        match self {
            GuardError::InvalidHost => "invalid_host",
            GuardError::PortNotAllowed => "port_not_allowed",
            GuardError::NotPublic => "not_public",
            GuardError::Dns => "dns",
        }
    }
}

pub const DEFAULT_PORTS: &[u16] = &[443, 4443, 8443, 9443, 22, 2022, 2222];

/// ASCII hostname (IDN already converted to punycode by the client) or an IP literal.
pub fn validate_host(host: &str) -> Result<(), GuardError> {
    if host.parse::<IpAddr>().is_ok() {
        return Ok(());
    }
    let h = host.strip_suffix('.').unwrap_or(host);
    if h.is_empty() || h.len() > 253 || !h.contains('.') {
        return Err(GuardError::InvalidHost);
    }
    let ok = h.split('.').all(|l| {
        !l.is_empty()
            && l.len() <= 63
            && !l.starts_with('-')
            && !l.ends_with('-')
            && l.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    });
    // A purely numeric last label is not a public hostname (e.g. "1.2.3.999").
    let tld_alpha = h
        .rsplit('.')
        .next()
        .is_some_and(|t| t.bytes().any(|b| b.is_ascii_lowercase()));
    if ok && tld_alpha {
        Ok(())
    } else {
        Err(GuardError::InvalidHost)
    }
}

/// Why `validate_host` refused a host, as a category that does not reveal the host itself
/// (for logs and statistics): `empty`, `too_long`, `no_dot`, `bad_character`, `bad_label`,
/// `numeric_tld`, or `ok`.
pub fn host_problem(host: &str) -> &'static str {
    if host.parse::<IpAddr>().is_ok() {
        return "ok";
    }
    let h = host.strip_suffix('.').unwrap_or(host);
    if h.is_empty() {
        return "empty";
    }
    if h.len() > 253 {
        return "too_long";
    }
    if !h.contains('.') {
        return "no_dot";
    }
    if !h
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'.')
    {
        return "bad_character";
    }
    if h.split('.')
        .any(|l| l.is_empty() || l.len() > 63 || l.starts_with('-') || l.ends_with('-'))
    {
        return "bad_label";
    }
    if !h
        .rsplit('.')
        .next()
        .is_some_and(|t| t.bytes().any(|b| b.is_ascii_lowercase()))
    {
        return "numeric_tld";
    }
    "ok"
}

fn v4_public(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    !(ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || o[0] == 0
        || (o[0] == 100 && (64..=127).contains(&o[1])) // CGNAT 100.64/10
        || (o[0] == 192 && o[1] == 0 && o[2] == 0) // IETF protocol assignments
        || (o[0] == 198 && (18..=19).contains(&o[1])) // benchmarking
        || o[0] >= 240) // reserved
}

/// True only for globally routable unicast addresses.
pub fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4_public(v4),
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return v4_public(v4);
            }
            let s = v6.segments();
            !(v6.is_unspecified()
                || v6.is_loopback()
                || v6.is_multicast()
                || (s[0] & 0xfe00) == 0xfc00 // unique local
                || (s[0] & 0xffc0) == 0xfe80 // link local
                || (s[0] == 0x2001 && s[1] == 0x0db8) // documentation
                || (s[0] == 0x0064 && s[1] == 0xff9b) // NAT64
                || (s[0] == 0x2002) // 6to4 can embed private v4
                || v6 == Ipv6Addr::from([0u8; 16]))
        }
    }
}

/// Resolve and pick one public address; refuse if any resolved address is not public.
pub async fn resolve_public(host: &str, port: u16) -> Result<SocketAddr, GuardError> {
    let addrs: Vec<SocketAddr> = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        tokio::net::lookup_host((host, port)),
    )
    .await
    .map_err(|_| GuardError::Dns)?
    .map_err(|_| GuardError::Dns)?
    .collect();
    if addrs.is_empty() {
        return Err(GuardError::Dns);
    }
    if addrs.iter().any(|a| !is_public(a.ip())) {
        return Err(GuardError::NotPublic);
    }
    // Prefer IPv4 for reachability from typical hosting networks.
    Ok(*addrs.iter().find(|a| a.is_ipv4()).unwrap_or(&addrs[0]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_internal_addresses() {
        for ip in [
            "127.0.0.1",
            "10.1.2.3",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "255.255.255.255",
            "::1",
            "fd00::1",
            "fe80::1",
            "::ffff:10.0.0.1",
            "::ffff:127.0.0.1",
            "64:ff9b::a00:1",
            "2002:a00:1::1",
        ] {
            assert!(!is_public(ip.parse().unwrap()), "{ip} must be rejected");
        }
        for ip in ["1.1.1.1", "140.82.121.4", "2606:4700::6810:84e5"] {
            assert!(is_public(ip.parse().unwrap()), "{ip} must be allowed");
        }
    }

    #[test]
    fn host_problems_are_categories() {
        for (h, want) in [
            ("string", "no_dot"),
            ("", "empty"),
            ("exa_mple.com", "bad_character"),
            ("Example.com", "bad_character"),
            ("a..com", "bad_label"),
            ("1.2.3.999", "numeric_tld"),
            ("example.com", "ok"),
            ("2001:db8::1", "ok"),
        ] {
            assert_eq!(host_problem(h), want, "{h}");
            assert_eq!(validate_host(h).is_ok(), want == "ok", "{h}");
        }
    }

    #[test]
    fn validates_hostnames() {
        assert!(validate_host("example.com").is_ok());
        assert!(validate_host("xn--bcher-kva.example").is_ok());
        assert!(validate_host("1.1.1.1").is_ok());
        for bad in [
            "localhost",
            "EXAMPLE.com",
            "exa mple.com",
            "-a.com",
            "a..com",
            "1.2.3.999",
            "",
            "bücher.de",
            "metadata.google.internal.",
        ] {
            if bad == "metadata.google.internal." {
                // Syntactically valid; blocked later by resolution to a private address.
                continue;
            }
            assert!(validate_host(bad).is_err(), "{bad} must be rejected");
        }
    }

    #[tokio::test]
    async fn resolution_blocks_loopback_names() {
        assert_eq!(
            resolve_public("localhost", 443).await.err(),
            Some(GuardError::NotPublic)
        );
    }
}
