//! AirAlert IoT controller — ESP32-C3/C6 target (no_std, Embassy).
//!
//! Bare-metal firmware sharing the exact same `airalert-controller-core` as the
//! Raspberry Pi target: the generated MQTT wire types, the registration
//! contract, and the sensor abstraction. This is the payoff of the all-Rust
//! controller — one core, two very different runtimes.
//!
//! Runtime: `esp-hal` + Embassy on RISC-V (native upstream Rust,
//! `riscv32imc-unknown-none-elf` — no vendor toolchain fork). `core` needs
//! `alloc`, provided here by `esp-alloc`.
//!
//! Status: the device loop is wired (announce + periodic measurement, built and
//! serialized via `core`). Wi-Fi (esp-wifi) + MQTT (embassy-net + rust-mqtt) and
//! a persisted device id (NVS flash) are the next step; until then the id is a
//! build-time stub and payloads are logged over the serial console.
#![no_std]
#![no_main]

extern crate alloc;

use alloc::boxed::Box;
use alloc::vec;
use alloc::vec::Vec;

use airalert_controller_core::contract;
use airalert_controller_core::models::DataAirQuality;
use airalert_controller_core::sensor::{self, MockSensor, Sensor};
use embassy_executor::Spawner;
use embassy_time::{Duration, Timer};
use esp_backtrace as _;
use esp_hal::timer::systimer::SystemTimer;

/// Controller target reported in the registration announce.
const TARGET: &str = "esp32";
/// Measurement interval until the cloud-assigned slot interval is wired in.
const MEASURE_INTERVAL: Duration = Duration::from_secs(10);

#[esp_hal_embassy::main]
async fn main(_spawner: Spawner) {
    let peripherals = esp_hal::init(esp_hal::Config::default());
    esp_alloc::heap_allocator!(72 * 1024);
    let systimer = SystemTimer::new(peripherals.SYSTIMER);
    esp_hal_embassy::init(systimer.alarm0);

    // TODO: read a stable id from NVS flash (self-assign + persist on first boot).
    let device_id = "air-esp32-0001";

    // Announce ourselves (built from the shared contract, serialized no_std).
    let announce = contract::announce(device_id, TARGET);
    let mut buf = [0u8; 128];
    if let Ok(n) = serde_json_core::to_slice(&announce, &mut buf) {
        esp_println::println!(
            "announce [{}]: {}",
            contract::REGISTRATION_TOPIC,
            core::str::from_utf8(&buf[..n]).unwrap_or("?")
        );
    }

    let mut sensors: Vec<Box<dyn Sensor>> = vec![Box::new(MockSensor)];
    let sensor_topic = contract::sensor_topic(device_id);

    loop {
        let readings = sensor::measure_all(&mut sensors);
        let daq = DataAirQuality {
            pm2_5: *readings.get("pm2_5").unwrap_or(&0.0),
            pm10: *readings.get("pm10").unwrap_or(&0.0),
            co2: *readings.get("co2").unwrap_or(&0.0),
            temperature: *readings.get("temperature").unwrap_or(&0.0),
            humidity: *readings.get("humidity").unwrap_or(&0.0),
        };
        let mut mbuf = [0u8; 256];
        if let Ok(n) = serde_json_core::to_slice(&daq, &mut mbuf) {
            esp_println::println!(
                "sensor [{}]: {}",
                sensor_topic,
                core::str::from_utf8(&mbuf[..n]).unwrap_or("?")
            );
        }
        Timer::after(MEASURE_INTERVAL).await;
    }
}
