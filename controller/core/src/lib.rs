//! AirAlert controller — shared **no_std** core.
//!
//! The common factors every hardware target reuses: the generated MQTT wire
//! types, the provider-neutral MQTT contract (topics + registration payloads),
//! and the sensor abstraction. No I/O, no networking, no async runtime — each
//! target (rpi/std, esp32/no_std+Embassy) provides those and drives its own
//! loop with these pieces.
#![cfg_attr(not(test), no_std)]
#![forbid(unsafe_code)]

extern crate alloc;

pub mod contract;
pub mod device_config;
pub mod models;
pub mod sensor;
