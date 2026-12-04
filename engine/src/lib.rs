//! checkmypqc.com engine: sans-IO TLS/SSH key-exchange probes, algorithm registry and classifier.
//!
//! The engine never touches the network. The host (the browser app, via Direct Sockets)
//! owns the sockets: it sends the bytes the engine produces and feeds back what it receives.
#![forbid(unsafe_code)]

pub mod cert;
pub mod classify;
pub mod findings;
pub mod reader;
pub mod registry;
pub mod ssh;
pub mod tls;

pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Hex excerpt of raw evidence, capped at 16 KB of output (PRD §8).
pub fn evidence_excerpt(bytes: &[u8]) -> String {
    const MAX_HEX: usize = 16 * 1024;
    let n = bytes.len().min(MAX_HEX / 2);
    let mut s = String::with_capacity(n * 2);
    for b in &bytes[..n] {
        s.push_str(&format!("{b:02x}"));
    }
    s
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(js_name = engineVersion)]
    pub fn engine_version() -> String {
        ENGINE_VERSION.into()
    }

    #[wasm_bindgen(js_name = registryJson)]
    pub fn registry_json() -> String {
        registry::REGISTRY_JSON.into()
    }

    /// Probe ids to run, in order: the browser-like probe, then each group alone.
    #[wasm_bindgen(js_name = tlsProbePlan)]
    pub fn tls_probe_plan() -> Vec<String> {
        tls::probe_plan()
    }

    /// Classify an observation (JSON) and return a classification (JSON).
    #[wasm_bindgen]
    pub fn classify(observation_json: &str) -> Result<String, JsError> {
        let obs: classify::ObservationInput = serde_json::from_str(observation_json)?;
        Ok(serde_json::to_string(&classify::classify(&obs))?)
    }

    fn step_json<T: serde::Serialize>(done: Option<T>) -> String {
        match done {
            Some(o) => serde_json::json!({ "done": true, "outcome": o }).to_string(),
            None => r#"{"done":false}"#.into(),
        }
    }

    #[wasm_bindgen]
    pub struct TlsProbe(tls::TlsProbe);

    #[wasm_bindgen]
    impl TlsProbe {
        #[wasm_bindgen(constructor)]
        pub fn new(host: &str, group: &str) -> Result<TlsProbe, JsError> {
            tls::TlsProbe::new(host, group)
                .map(TlsProbe)
                .map_err(|e| JsError::new(&e))
        }
        #[wasm_bindgen(js_name = clientHello)]
        pub fn client_hello(&self) -> Vec<u8> {
            self.0.client_hello().to_vec()
        }
        pub fn feed(&mut self, data: &[u8]) -> String {
            match self.0.feed(data) {
                tls::Step::NeedMore => step_json::<()>(None),
                tls::Step::Done(o) => step_json(Some(o)),
            }
        }
        pub fn eof(&mut self) -> String {
            step_json(Some(self.0.eof()))
        }
    }

    #[wasm_bindgen]
    pub struct SshProbe(ssh::SshProbe);

    #[wasm_bindgen]
    impl SshProbe {
        #[wasm_bindgen(constructor)]
        pub fn new() -> SshProbe {
            SshProbe(ssh::SshProbe::new())
        }
        #[wasm_bindgen(js_name = clientHello)]
        pub fn client_hello(&self) -> Vec<u8> {
            self.0.client_hello()
        }
        /// Bytes to send after a feed (the ML-KEM exchange once the KEXINIT is read).
        pub fn outgoing(&mut self) -> Vec<u8> {
            self.0.outgoing()
        }
        /// True once the KEXINIT is read: `eof` then returns a usable result.
        #[wasm_bindgen(js_name = hasResult)]
        pub fn has_result(&self) -> bool {
            self.0.has_result()
        }
        pub fn feed(&mut self, data: &[u8]) -> String {
            match self.0.feed(data) {
                ssh::Step::NeedMore => step_json::<()>(None),
                ssh::Step::Done(o) => step_json(Some(o)),
            }
        }
        pub fn eof(&mut self) -> String {
            step_json(Some(self.0.eof()))
        }
    }
}
