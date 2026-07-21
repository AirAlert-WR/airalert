//! Broker-bootstrap config (the shared `config.toml` every device fetches).
//!
//! Only the `[mqtt]` table is meaningful to the controller: how to reach the
//! broker plus the shared registration credential. There is **no device id** —
//! the controller self-assigns one. Unknown keys (cert paths, …) are ignored.

use serde::Deserialize;

#[derive(Debug, Deserialize, Default)]
pub struct Config {
    #[serde(default)]
    pub mqtt: BrokerConfig,
}

#[derive(Debug, Deserialize)]
pub struct BrokerConfig {
    #[serde(default = "default_host")]
    pub host: String,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub use_tls: bool,
}

fn default_host() -> String {
    "127.0.0.1".to_string()
}
fn default_port() -> u16 {
    1883
}

impl Default for BrokerConfig {
    fn default() -> Self {
        Self {
            host: default_host(),
            port: default_port(),
            username: String::new(),
            password: String::new(),
            use_tls: false,
        }
    }
}

/// Load the config, falling back to hard-coded defaults when the file is
/// missing or malformed (matching the Python controller's lenient behaviour).
pub fn load(path: &str) -> Config {
    match std::fs::read_to_string(path) {
        Ok(text) => toml::from_str(&text).unwrap_or_else(|e| {
            eprintln!("config: parse error in {path}: {e}; using defaults");
            Config::default()
        }),
        Err(_) => {
            eprintln!("config: {path} not found; using defaults");
            Config::default()
        }
    }
}
