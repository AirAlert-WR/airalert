//! Compile-time configuration for the ESP32 firmware.
//!
//! Unlike the Pi (which fetches `config.toml` over HTTP on first boot), the
//! ESP32 needs Wi-Fi credentials *before* it has a network, so they are baked in
//! at build time via env vars (with dev defaults). The broker settings mirror the
//! shared bootstrap. A provisioning portal / flashed config is the productionised
//! alternative.
//!
//! Override at build time, e.g.:
//!   WIFI_SSID=myssid WIFI_PASSWORD=secret BROKER_HOST=cloud.local \
//!   cargo xtask esp32 build --release

macro_rules! env_or {
    ($key:literal, $default:literal) => {
        match option_env!($key) {
            Some(v) => v,
            None => $default,
        }
    };
}

// Used on the compile-time-credentials path (without the `provisioning` feature).
#[allow(dead_code)]
pub const WIFI_SSID: &str = env_or!("WIFI_SSID", "airalert");
#[allow(dead_code)]
pub const WIFI_PASSWORD: &str = env_or!("WIFI_PASSWORD", "airalert");

/// Broker host (name resolved via DNS). Port defaults to 1883 (plaintext) or
/// 8883 with the `tls` feature.
pub const BROKER_HOST: &str = env_or!("BROKER_HOST", "airalert.local");
#[cfg(not(feature = "tls"))]
pub const BROKER_PORT: u16 = 1883;
#[cfg(feature = "tls")]
pub const BROKER_PORT: u16 = 8883;

/// Shared registration credential (same as the Pi's broker bootstrap).
pub const MQTT_USERNAME: &str = env_or!("MQTT_USERNAME", "airalert-device");
pub const MQTT_PASSWORD: &str = env_or!("MQTT_PASSWORD", "airalert-device-secret");
