// How to enable (transition) or require post-quantum key exchange, per server, runtime or provider.
//
// Every entry comes from the vendor's own documentation, read on `checked`; `source` is the page
// to re-read when updating it. Code is never translated. Notes (`note: true`) are translated in the
// locale files under `guide.<id>.<transition|require>`. A mode set to null means the product has no
// way to do it. Keep this file free of imports: scripts/llms.ts reads it at build time.

export type GuideGroup = "server" | "runtime" | "cloud" | "ssh";

export interface GuideStep {
  file?: string;
  code?: string;
  note?: boolean;
}

export interface Guide {
  id: string;
  name: string;
  group: GuideGroup;
  protocol: "tls" | "ssh";
  /** Minimum versions or conditions, in English product terms (not translated). */
  needs: string;
  transition: GuideStep;
  require: GuideStep | null;
  source: string;
  checked: string;
}

export const GUIDE_GROUPS: GuideGroup[] = ["server", "runtime", "cloud", "ssh"];

const D = "2026-12-04";

export const GUIDES: Guide[] = [
  // ---- Web servers and proxies ----
  {
    id: "nginx",
    name: "nginx",
    group: "server",
    protocol: "tls",
    needs: "nginx built with OpenSSL 3.5+ (check with nginx -V)",
    transition: {
      file: "nginx.conf (http or server block)",
      code: "ssl_protocols TLSv1.2 TLSv1.3;\n# OpenSSL 3.5+ already prefers X25519MLKEM768 when ssl_ecdh_curve is not set.\n# To set it explicitly, keep the \"/\": it makes the server ask for the hybrid\n# even from clients that sent only an X25519 key share.\nssl_ecdh_curve X25519MLKEM768/X25519:prime256v1:secp384r1;",
      note: true,
    },
    require: {
      file: "nginx.conf",
      code: "ssl_protocols TLSv1.3;\nssl_ecdh_curve X25519MLKEM768:SecP256r1MLKEM768:SecP384r1MLKEM1024;",
    },
    source: "https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ecdh_curve",
    checked: D,
  },
  {
    id: "apache",
    name: "Apache httpd (mod_ssl)",
    group: "server",
    protocol: "tls",
    needs: "httpd 2.4.8+ built with OpenSSL 3.5+",
    transition: {
      file: "ssl.conf (server or virtual host)",
      code: "SSLProtocol -all +TLSv1.2 +TLSv1.3\nSSLOpenSSLConfCmd Groups X25519MLKEM768/X25519:secp256r1:secp384r1",
      note: true,
    },
    require: {
      file: "ssl.conf",
      code: "SSLProtocol -all +TLSv1.3\nSSLOpenSSLConfCmd Groups X25519MLKEM768:SecP256r1MLKEM768:SecP384r1MLKEM1024",
    },
    source: "https://httpd.apache.org/docs/2.4/mod/mod_ssl.html#sslopensslconfcmd",
    checked: D,
  },
  {
    id: "haproxy",
    name: "HAProxy",
    group: "server",
    protocol: "tls",
    needs: "HAProxy Community 3.3+ or Enterprise 3.2+ (AWS-LC builds), or a build linked with OpenSSL 3.5+",
    transition: {
      file: "haproxy.cfg",
      code: "global\n  ssl-default-bind-options ssl-min-ver TLSv1.2\n  ssl-default-bind-curves X25519MLKEM768:X25519:P-256",
      note: true,
    },
    require: {
      file: "haproxy.cfg",
      code: "global\n  ssl-default-bind-options ssl-min-ver TLSv1.3\n  ssl-default-bind-curves X25519MLKEM768:SecP256r1MLKEM768:SecP384r1MLKEM1024",
      note: true,
    },
    source: "https://www.haproxy.com/blog/how-to-enable-post-quantum-cryptography-and-tls-termination-with-haproxy",
    checked: D,
  },
  {
    id: "caddy",
    name: "Caddy",
    group: "server",
    protocol: "tls",
    needs: "Caddy 2.10.0+",
    transition: { note: true },
    require: {
      file: "Caddyfile",
      code: "example.com {\n  tls {\n    protocols tls1.3\n    curves x25519mlkem768\n  }\n}",
    },
    source: "https://caddyserver.com/docs/caddyfile/directives/tls",
    checked: D,
  },
  {
    id: "traefik",
    name: "Traefik",
    group: "server",
    protocol: "tls",
    needs: "Traefik 3.5.0+ (SecP256r1MLKEM768 and SecP384r1MLKEM1024 names from 3.7.7)",
    transition: { note: true },
    require: {
      file: "dynamic configuration (YAML)",
      code: "tls:\n  options:\n    default:\n      minVersion: VersionTLS13\n      curvePreferences:\n        - X25519MLKEM768\n        - SecP256r1MLKEM768   # 3.7.7+\n        - SecP384r1MLKEM1024  # 3.7.7+",
    },
    source: "https://raw.githubusercontent.com/traefik/traefik/master/CHANGELOG.md",
    checked: D,
  },
  {
    id: "envoy",
    name: "Envoy",
    group: "server",
    protocol: "tls",
    needs: "Envoy 1.40.0+ for the default; earlier versions need ecdh_curves set",
    transition: {
      file: "DownstreamTlsContext",
      code: "common_tls_context:\n  tls_params:\n    tls_minimum_protocol_version: TLSv1_2\n    ecdh_curves: [X25519MLKEM768, X25519, P-256]",
      note: true,
    },
    require: {
      file: "DownstreamTlsContext",
      code: "common_tls_context:\n  tls_params:\n    tls_minimum_protocol_version: TLSv1_3\n    ecdh_curves: [X25519MLKEM768]",
    },
    source: "https://raw.githubusercontent.com/envoyproxy/envoy/main/changelogs/1.40.0.yaml",
    checked: D,
  },
  {
    id: "ingress-nginx",
    name: "Kubernetes ingress-nginx",
    group: "server",
    protocol: "tls",
    needs: "A controller image built with OpenSSL 3.5+ (the project was retired in March 2026)",
    transition: {
      file: "controller ConfigMap",
      code: 'data:\n  ssl-ecdh-curve: "X25519MLKEM768/X25519:prime256v1:secp384r1"',
      note: true,
    },
    require: {
      file: "controller ConfigMap",
      code: 'data:\n  ssl-protocols: "TLSv1.3"\n  ssl-ecdh-curve: "X25519MLKEM768"',
    },
    source: "https://kubernetes.github.io/ingress-nginx/user-guide/nginx-configuration/configmap/",
    checked: D,
  },

  // ---- Cloud and CDN ----
  {
    id: "aws-elb",
    name: "AWS Application / Network Load Balancer",
    group: "cloud",
    protocol: "tls",
    needs: "An HTTPS (ALB) or TLS (NLB) listener; post-quantum policies exist since November 2025",
    transition: {
      code: "aws elbv2 modify-listener --listener-arn LISTENER_ARN \\\n  --ssl-policy ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09",
      note: true,
    },
    require: {
      code: "aws elbv2 modify-listener --listener-arn LISTENER_ARN \\\n  --ssl-policy ELBSecurityPolicy-TLS13-1-3-PQ-2025-09",
      note: true,
    },
    source: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/describe-ssl-policies.html",
    checked: D,
  },
  {
    id: "aws-cloudfront",
    name: "AWS CloudFront",
    group: "cloud",
    protocol: "tls",
    needs: "Any distribution (viewer connections)",
    transition: { note: true },
    require: { note: true },
    source: "https://aws.amazon.com/about-aws/whats-new/2025/09/amazon-cloudfront-TLS-policy-post-quantum-support/",
    checked: D,
  },
  {
    id: "aws-apigw",
    name: "AWS API Gateway (REST, custom domain)",
    group: "cloud",
    protocol: "tls",
    needs: "A regional or private REST API custom domain",
    transition: {
      code: "aws apigateway update-domain-name --domain-name DOMAIN_NAME \\\n  --patch-operations op=replace,path=/securityPolicy,value=SecurityPolicy_TLS13_1_2_PQ_2025_09",
      note: true,
    },
    require: null,
    source: "https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-security-policies-list.html",
    checked: D,
  },
  {
    id: "gcp-lb",
    name: "Google Cloud Load Balancing",
    group: "cloud",
    protocol: "tls",
    needs: "A load balancer that supports SSL policies (Application LB, proxy Network LB)",
    transition: {
      code: "gcloud compute ssl-policies update POLICY_NAME --post-quantum-key-exchange ENABLED\n# regional policy: add --region REGION",
      note: true,
    },
    require: null,
    source: "https://docs.cloud.google.com/load-balancing/docs/ssl-policies-concepts",
    checked: D,
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    group: "cloud",
    protocol: "tls",
    needs: "A proxied hostname with TLS 1.3 enabled",
    transition: { note: true },
    require: { note: true },
    source: "https://developers.cloudflare.com/ssl/post-quantum-cryptography/",
    checked: D,
  },
  {
    id: "azure-frontdoor",
    name: "Azure Front Door (Standard / Premium)",
    group: "cloud",
    protocol: "tls",
    needs: "Front Door Standard or Premium (not classic)",
    transition: { note: true },
    require: { note: true },
    source: "https://learn.microsoft.com/en-us/azure/frontdoor/tls-key-exchange-policy",
    checked: D,
  },
  {
    id: "azure-appservice",
    name: "Azure App Service",
    group: "cloud",
    protocol: "tls",
    needs: "Public Azure, clients using TLS 1.3",
    transition: { note: true },
    require: null,
    source: "https://learn.microsoft.com/en-us/azure/app-service/overview-tls",
    checked: D,
  },
  {
    id: "akamai",
    name: "Akamai",
    group: "cloud",
    protocol: "tls",
    needs: "TLS 1.3 enabled on the property",
    transition: { note: true },
    require: null,
    source: "https://techdocs.akamai.com/terraform/docs/pqc-client-to-edge",
    checked: D,
  },
  {
    id: "fastly",
    name: "Fastly",
    group: "cloud",
    protocol: "tls",
    needs: "TLS 1.3 enabled",
    transition: { note: true },
    require: null,
    source: "https://www.fastly.com/documentation/guides/getting-started/domains/securing-domains/tls-prerequisites-and-limitations/",
    checked: D,
  },
  {
    id: "scaleway",
    name: "Scaleway (Load Balancer, Serverless Containers, Edge Services)",
    group: "cloud",
    protocol: "tls",
    needs: "No documented post-quantum support",
    transition: { note: true },
    require: null,
    source: "https://www.scaleway.com/en/docs/changelog/",
    checked: D,
  },
  // ---- Languages and libraries ----
  {
    id: "go",
    name: "Go (crypto/tls)",
    group: "runtime",
    protocol: "tls",
    needs: "Go 1.24+ (SecP256r1MLKEM768 and SecP384r1MLKEM1024 also on by default from Go 1.26)",
    transition: {
      file: "server.go",
      code: "// Go 1.24+: leave CurvePreferences unset; X25519MLKEM768 is on by default.\ncfg := &tls.Config{\n    MinVersion: tls.VersionTLS12,\n}",
      note: true,
    },
    require: {
      file: "server.go",
      code: "cfg := &tls.Config{\n    MinVersion: tls.VersionTLS13,\n    CurvePreferences: []tls.CurveID{\n        tls.X25519MLKEM768,\n        tls.SecP256r1MLKEM768,  // Go 1.26+\n        tls.SecP384r1MLKEM1024, // Go 1.26+\n    },\n}",
    },
    source: "https://go.dev/doc/go1.24",
    checked: D,
  },
  {
    id: "java",
    name: "Java (JSSE)",
    group: "runtime",
    protocol: "tls",
    needs: "JDK 27+ (JEP 527); JDK 21 and 25 have no hybrid key exchange",
    transition: {
      code: "-Djdk.tls.namedGroups=X25519MLKEM768,x25519,secp256r1,secp384r1",
      note: true,
    },
    require: {
      code: "-Djdk.tls.namedGroups=X25519MLKEM768,SecP256r1MLKEM768,SecP384r1MLKEM1024 \\\n-Djdk.tls.server.protocols=TLSv1.3",
    },
    source: "https://inside.java/2026/02/17/tls-post-quantum-hybrid-key-exchange/",
    checked: D,
  },
  {
    id: "node",
    name: "Node.js",
    group: "runtime",
    protocol: "tls",
    needs: "Node.js 24.5+ or 22.20+ (bundled OpenSSL 3.5)",
    transition: {
      file: "server.js",
      code: 'tls.createServer({\n  ecdhCurve: "X25519MLKEM768:X25519:P-256:P-384",\n  // key, cert, ...\n});',
      note: true,
    },
    require: {
      file: "server.js",
      code: 'tls.createServer({\n  minVersion: "TLSv1.3",\n  ecdhCurve: "X25519MLKEM768:SecP256r1MLKEM768:SecP384r1MLKEM1024",\n});',
    },
    source: "https://nodejs.org/api/tls.html",
    checked: D,
  },
  {
    id: "windows",
    name: "Windows Schannel (IIS, .NET on Windows)",
    group: "runtime",
    protocol: "tls",
    needs: "Windows 11 24H2+ or Windows Server 2025 with the 2026 cumulative updates (Server 2025: KB5099536)",
    transition: {
      file: "PowerShell (administrator)",
      code: 'Enable-TlsEccCurve -Name "X25519_MLKEM768" -Position 0',
      note: true,
    },
    require: null,
    source: "https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/windows-tls-1-3-and-post-quantum-crypto-faq/4556389",
    checked: D,
  },
  {
    id: "rustls",
    name: "Rust (rustls)",
    group: "runtime",
    protocol: "tls",
    needs: "rustls 0.23.27+ with the aws-lc-rs provider (the default)",
    transition: { note: true },
    require: {
      file: "main.rs",
      code: "use rustls::crypto::aws_lc_rs::{default_provider, kx_group};\nlet provider = rustls::crypto::CryptoProvider {\n    kx_groups: vec![kx_group::X25519MLKEM768],\n    ..default_provider()\n};\nlet config = rustls::ServerConfig::builder_with_provider(provider.into())\n    .with_protocol_versions(&[&rustls::version::TLS13])?;",
    },
    source: "https://docs.rs/rustls/latest/rustls/manual/_05_defaults/index.html",
    checked: D,
  },

  // ---- SSH ----
  {
    id: "openssh",
    name: "OpenSSH",
    group: "ssh",
    protocol: "ssh",
    needs: "OpenSSH 10.0+ uses mlkem768x25519-sha256 by default (offered since 9.9; sntrup761 since 9.0)",
    transition: {
      file: "/etc/ssh/sshd_config",
      code: "# OpenSSH 10.0+: the default list already starts with mlkem768x25519-sha256.\n# Remove any KexAlgorithms line that drops it, or put post-quantum first:\nKexAlgorithms ^mlkem768x25519-sha256,sntrup761x25519-sha512\n\n# Host key (US government statement, 30 Dec 2026): add a P-384 key next to the others,\n#   ssh-keygen -t ecdsa -b 384 -f /etc/ssh/ssh_host_ecdsa384_key -N ''\nHostKey /etc/ssh/ssh_host_ecdsa384_key\nHostKey /etc/ssh/ssh_host_rsa_key\nHostKey /etc/ssh/ssh_host_ecdsa_key\nHostKey /etc/ssh/ssh_host_ed25519_key\n# OpenSSH clients learn added host keys (UpdateHostKeys, OpenSSH 8.5+). Once they have,\n# remove the last two lines (P-256 and Ed25519).\n\n# then check and reload:\n#   sshd -T | grep -iE 'kexalgorithms|hostkey'\n#   systemctl reload ssh",
      note: true,
    },
    require: {
      file: "/etc/ssh/sshd_config",
      code: "KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com",
      note: true,
    },
    source: "https://www.openssh.org/pq.html",
    checked: D,
  },
  {
    id: "dropbear",
    name: "Dropbear",
    group: "ssh",
    protocol: "ssh",
    needs: "Dropbear 2025.87+",
    transition: { note: true },
    require: null,
    source: "https://matt.ucc.asn.au/dropbear/CHANGES",
    checked: D,
  },
  {
    id: "go-ssh",
    name: "Go (golang.org/x/crypto/ssh)",
    group: "ssh",
    protocol: "ssh",
    needs: "golang.org/x/crypto v0.38.0+ and Go 1.24+",
    transition: { note: true },
    require: {
      file: "server.go",
      code: "cfg := &ssh.ServerConfig{\n    Config: ssh.Config{\n        KeyExchanges: []string{ssh.KeyExchangeMLKEM768X25519},\n    },\n}",
    },
    source: "https://go.googlesource.com/crypto/+/refs/heads/master/ssh/common.go",
    checked: D,
  },
  {
    id: "libssh",
    name: "libssh",
    group: "ssh",
    protocol: "ssh",
    needs: "libssh 0.12.0+",
    transition: { note: true },
    require: null,
    source: "https://www.libssh.org/author/jjelen/page/3/",
    checked: D,
  },
];
