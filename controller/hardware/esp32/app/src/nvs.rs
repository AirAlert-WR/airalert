//! Runtime configuration in NVS/flash.
//!
//! The firmware's primary config source: a small blob at [`NVS_OFFSET`] holding
//! Wi-Fi + broker + MQTT settings in the shared `core::device_config` wire format
//! (the exact bytes `cargo xtask esp32 provision` writes). Reading is total —
//! a blank/erased region simply decodes to `None`, letting the caller fall back
//! to the compile-time dev config or a setup portal.
//!
//! `NVS_OFFSET` MUST point to a free flash region per the device's partition
//! table, and must match the provisioner's offset.

use airalert_controller_core::device_config::{decode, DeviceConfig};
use embedded_storage::ReadStorage;
use esp_storage::FlashStorage;

/// Flash offset of the config blob (matches `xtask esp32 provision`).
pub const NVS_OFFSET: u32 = 0x9000;

/// Largest blob we read back: magic + version + port + five max-length fields.
const READ_LEN: usize = 4 + 1 + 2 + 5 * (1 + 64);

/// Read and decode the runtime config from flash. `None` when blank/invalid.
pub fn read_config(flash: &mut FlashStorage) -> Option<DeviceConfig> {
    let mut buf = [0u8; READ_LEN];
    flash.read(NVS_OFFSET, &mut buf).ok()?;
    decode(&buf)
}
