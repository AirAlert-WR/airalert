//! Device **runtime configuration** stored in ESP32 NVS/flash.
//!
//! One firmware, configured at runtime: Wi-Fi credentials **and** the broker
//! endpoint + MQTT account all live in a small flash blob, not baked into the
//! binary. `cargo xtask esp32 provision …` writes this blob (via [`encode`]); the
//! firmware reads it back on boot (via [`decode`]). The compile-time values in
//! the firmware's `config.rs` are only a dev fallback (feature-gated), so the
//! *same* binary talks to different brokers purely by re-provisioning NVS.
//!
//! Wire layout (little-endian, versioned, self-describing):
//! ```text
//! MAGIC "AACF" (4) | VERSION (1) | broker_port u16 (2) | then 5 length-prefixed
//! UTF-8 strings, each LEN u8 + bytes: ssid, psk, broker_host, mqtt_username,
//! mqtt_password
//! ```
//! `decode` is total (returns `None` on any malformed/blank/oversized blob), so a
//! blank flash region simply means "no config" and the firmware uses its fallback.

use alloc::string::{String, ToString};
use alloc::vec::Vec;

/// Format magic — "AirAlert Config Format".
pub const MAGIC: &[u8; 4] = b"AACF";
/// Current blob version.
pub const VERSION: u8 = 1;

/// Per-field upper bounds (kept small; a full blob fits comfortably in 512 B).
pub const SSID_MAX: usize = 32;
pub const PSK_MAX: usize = 64;
pub const HOST_MAX: usize = 64;
pub const USER_MAX: usize = 64;
pub const PASS_MAX: usize = 64;

/// Borrowed config fields to encode (what the provisioner supplies).
pub struct DeviceConfigParams<'a> {
    pub ssid: &'a str,
    pub psk: &'a str,
    pub broker_host: &'a str,
    pub broker_port: u16,
    pub mqtt_username: &'a str,
    pub mqtt_password: &'a str,
}

/// Owned config fields read back from flash (what the firmware consumes).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceConfig {
    pub ssid: String,
    pub psk: String,
    pub broker_host: String,
    pub broker_port: u16,
    pub mqtt_username: String,
    pub mqtt_password: String,
}

fn field_ok(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max
}

/// Encode a config blob, or `None` if any field violates its bound (empty or too
/// long). Empty ssid/host/username/password are rejected — a valid blob is always
/// fully specified.
pub fn encode(p: &DeviceConfigParams) -> Option<Vec<u8>> {
    if !field_ok(p.ssid, SSID_MAX)
        || p.psk.len() > PSK_MAX
        || !field_ok(p.broker_host, HOST_MAX)
        || !field_ok(p.mqtt_username, USER_MAX)
        || !field_ok(p.mqtt_password, PASS_MAX)
        || p.broker_port == 0
    {
        return None;
    }
    let mut buf = Vec::new();
    buf.extend_from_slice(MAGIC);
    buf.push(VERSION);
    buf.extend_from_slice(&p.broker_port.to_le_bytes());
    for s in [
        p.ssid,
        p.psk,
        p.broker_host,
        p.mqtt_username,
        p.mqtt_password,
    ] {
        buf.push(s.len() as u8);
        buf.extend_from_slice(s.as_bytes());
    }
    Some(buf)
}

/// Read one length-prefixed UTF-8 string at `*pos`, advancing `*pos`. Bounds-checked.
fn take_str(buf: &[u8], pos: &mut usize, max: usize) -> Option<String> {
    let len = *buf.get(*pos)? as usize;
    if len > max {
        return None;
    }
    let start = *pos + 1;
    let end = start.checked_add(len)?;
    let bytes = buf.get(start..end)?;
    *pos = end;
    Some(core::str::from_utf8(bytes).ok()?.to_string())
}

/// Decode a config blob written by [`encode`]. Total: any malformed, blank or
/// truncated buffer yields `None`.
pub fn decode(buf: &[u8]) -> Option<DeviceConfig> {
    if buf.len() < 7 || &buf[0..4] != MAGIC || buf[4] != VERSION {
        return None;
    }
    let broker_port = u16::from_le_bytes([buf[5], buf[6]]);
    if broker_port == 0 {
        return None;
    }
    let mut pos = 7;
    let ssid = take_str(buf, &mut pos, SSID_MAX)?;
    let psk = take_str(buf, &mut pos, PSK_MAX)?;
    let broker_host = take_str(buf, &mut pos, HOST_MAX)?;
    let mqtt_username = take_str(buf, &mut pos, USER_MAX)?;
    let mqtt_password = take_str(buf, &mut pos, PASS_MAX)?;
    if ssid.is_empty()
        || broker_host.is_empty()
        || mqtt_username.is_empty()
        || mqtt_password.is_empty()
    {
        return None;
    }
    Some(DeviceConfig {
        ssid,
        psk,
        broker_host,
        broker_port,
        mqtt_username,
        mqtt_password,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params<'a>(ssid: &'a str, host: &'a str, port: u16) -> DeviceConfigParams<'a> {
        DeviceConfigParams {
            ssid,
            psk: "wifi-secret",
            broker_host: host,
            broker_port: port,
            mqtt_username: "airalert-device",
            mqtt_password: "airalert-device-secret",
        }
    }

    #[test]
    fn roundtrip() {
        let p = params("home-wifi", "broker.a.local", 1883);
        let blob = encode(&p).expect("encode");
        let got = decode(&blob).expect("decode");
        assert_eq!(got.ssid, "home-wifi");
        assert_eq!(got.broker_host, "broker.a.local");
        assert_eq!(got.broker_port, 1883);
        assert_eq!(got.mqtt_username, "airalert-device");
        assert_eq!(got.mqtt_password, "airalert-device-secret");
    }

    /// The acceptance property: one format, two broker configs — distinct blobs
    /// that decode to the two brokers (what "two brokers via NVS only" rests on).
    #[test]
    fn two_broker_configs_differ_and_decode() {
        let a = encode(&params("wifi", "broker.a.local", 1883)).unwrap();
        let b = encode(&params("wifi", "broker.b.example", 8883)).unwrap();
        assert_ne!(
            a, b,
            "different broker configs must produce different blobs"
        );
        assert_eq!(decode(&a).unwrap().broker_host, "broker.a.local");
        assert_eq!(decode(&a).unwrap().broker_port, 1883);
        assert_eq!(decode(&b).unwrap().broker_host, "broker.b.example");
        assert_eq!(decode(&b).unwrap().broker_port, 8883);
    }

    #[test]
    fn blank_and_garbage_decode_to_none() {
        assert!(decode(&[]).is_none());
        assert!(decode(&[0xff; 64]).is_none()); // erased flash
        assert!(decode(b"AACFxxx").is_none()); // bad version/short
        let mut blob = encode(&params("wifi", "h", 1883)).unwrap();
        blob.truncate(blob.len() - 1); // truncated last field
        assert!(decode(&blob).is_none());
    }

    #[test]
    fn rejects_invalid_params() {
        assert!(encode(&params("", "h", 1883)).is_none()); // empty ssid
        assert!(encode(&params("wifi", "h", 0)).is_none()); // zero port
        let long = "x".repeat(SSID_MAX + 1);
        assert!(encode(&params(&long, "h", 1883)).is_none()); // ssid too long
    }
}
