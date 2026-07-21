//! Provider-neutral MQTT contract shared by every controller target and the
//! cloud (mirrors `shared/src/mqtt.ts`).

use alloc::format;
use alloc::string::String;

use crate::models::DeviceAnnounce;

/// Shared topic every device announces itself on.
pub const REGISTRATION_TOPIC: &str = "registration";
/// Retained per-device status values (offline is delivered by the last will).
pub const DEVICE_ONLINE: &str = "online";
pub const DEVICE_OFFLINE: &str = "offline";
/// Task name that triggers a measurement cycle.
pub const TASK_SENSOR: &str = "sensor";

const SEG_SENSOR: &str = "sensor";
const SEG_TASK: &str = "task";
const SEG_STATUS: &str = "status";

/// Uplink topic a controller publishes measurements on: `<id>/sensor`.
pub fn sensor_topic(device_id: &str) -> String {
    format!("{device_id}/{SEG_SENSOR}")
}
/// Downlink topic the cloud sends task commands on: `<id>/task`.
pub fn task_topic(device_id: &str) -> String {
    format!("{device_id}/{SEG_TASK}")
}
/// Retained status topic for a device: `<id>/status`.
pub fn status_topic(device_id: &str) -> String {
    format!("{device_id}/{SEG_STATUS}")
}

/// Build the registration announce payload for this device.
pub fn announce(device_id: &str, target: &str) -> DeviceAnnounce {
    DeviceAnnounce {
        device_id: String::from(device_id),
        target: Some(String::from(target)),
        firmware: None,
    }
}
