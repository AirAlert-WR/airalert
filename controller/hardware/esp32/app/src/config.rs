//! Compile-time **dev fallback** for the ESP32 firmware (feature `dev-fallback`).
//!
//! The firmware's real configuration lives in NVS/flash and is read at runtime
//! (`nvs.rs`) — one binary, provisioned per device with
//! `cargo xtask esp32 provision`. These baked-in values are only used when the
//! flash is blank *and* the `dev-fallback` feature is on (dev / CI / QEMU), so a
//! fresh board still boots without a provisioning step.
//!
//! Override the baked defaults at build time, e.g.:
//!   WIFI_SSID=myssid WIFI_PASSWORD=secret BROKER_HOST=cloud.local \
//!   cargo xtask esp32 build --release

#![cfg(feature = "dev-fallback")]

use airalert_controller_core::device_config::DeviceConfig;
use alloc::string::ToString;

macro_rules! env_or {
    ($key:literal, $default:literal) => {
        match option_env!($key) {
            Some(v) => v,
            None => $default,
        }
    };
}

const WIFI_SSID: &str = env_or!("WIFI_SSID", "airalert");
const WIFI_PASSWORD: &str = env_or!("WIFI_PASSWORD", "airalert");
/// Broker host (name resolved via DNS).
const BROKER_HOST: &str = env_or!("BROKER_HOST", "airalert.local");
/// Shared registration credential (same as the Pi's broker bootstrap).
const MQTT_USERNAME: &str = env_or!("MQTT_USERNAME", "airalert-device");
const MQTT_PASSWORD: &str = env_or!("MQTT_PASSWORD", "airalert-device-secret");

/// Broker port defaults to 1883 (plaintext) or 8883 with the `tls` feature.
#[cfg(not(feature = "tls"))]
const BROKER_PORT: u16 = 1883;
#[cfg(feature = "tls")]
const BROKER_PORT: u16 = 8883;

/// The compile-time dev config, as the same `DeviceConfig` NVS would yield.
pub fn fallback_config() -> DeviceConfig {
    DeviceConfig {
        ssid: WIFI_SSID.to_string(),
        psk: WIFI_PASSWORD.to_string(),
        broker_host: BROKER_HOST.to_string(),
        broker_port: BROKER_PORT,
        mqtt_username: MQTT_USERNAME.to_string(),
        mqtt_password: MQTT_PASSWORD.to_string(),
    }
}
