//! Device identity for the self-registration model (mirrors the Python
//! controller's `src/utils/identity.py`).
//!
//! On first boot the controller self-assigns a stable id and persists it. The
//! id is the MQTT client id, is carried in the registration announce, and
//! prefixes the per-device topics. The cloud never hands one down.

use std::fs;
use uuid::Uuid;

/// Default location of the persisted device id (relative to the working dir).
pub const DEFAULT_ID_FILE: &str = "device_id";

/// Return this device's stable id, generating and persisting one on first use.
pub fn load_or_create_device_id(path: &str) -> anyhow::Result<String> {
    if let Ok(existing) = fs::read_to_string(path) {
        let trimmed = existing.trim();
        if !trimmed.is_empty() {
            return Ok(trimmed.to_string());
        }
    }

    let id = format!("air-{}", &Uuid::new_v4().simple().to_string()[..12]);
    fs::write(path, format!("{id}\n"))?;
    eprintln!("identity: assigned new device id {id} (persisted at {path})");
    Ok(id)
}
