//! AirAlert IoT controller — Raspberry Pi target (std).
//!
//! Implements the shared registration model over the `airalert-controller-core`
//! contract, with the same uniform interface (contract.md): `--config`, `--mock`,
//! `--selftest`. Wire types come from `core` (generated from the shared schema).

mod config;
mod identity;
mod mqtt;
mod sensors;

use airalert_controller_core::{models::DataAirQuality, sensor};
use clap::Parser;

/// Controller target reported in the registration announce.
const TARGET: &str = "rpi";

#[derive(Parser, Debug)]
#[command(about = "AirAlert IoT controller (Raspberry Pi)")]
struct Args {
    /// Path to the broker-bootstrap config file.
    #[arg(long, default_value = "config.toml")]
    config: String,
    /// Path the self-assigned device id is persisted at.
    #[arg(long, default_value = identity::DEFAULT_ID_FILE)]
    device_id_file: String,
    /// Force dummy sensors — no measuring hardware required.
    #[arg(long)]
    mock: bool,
    /// Run one local measurement cycle, print it as JSON, exit 0 (no broker).
    #[arg(long)]
    selftest: bool,
}

fn main() -> anyhow::Result<()> {
    let args = Args::parse();
    if args.selftest {
        return run_selftest();
    }
    run(&args)
}

/// One local measurement cycle printed as the shared `DataAirQuality` JSON.
/// Exercises the generated model end-to-end; needs no infrastructure.
fn run_selftest() -> anyhow::Result<()> {
    let mut sensors = sensors::build_sensors(true);
    let readings = sensor::measure_all(&mut sensors);
    let daq: DataAirQuality = serde_json::from_value(serde_json::to_value(readings)?)?;
    println!("{}", serde_json::to_string(&daq)?);
    Ok(())
}

fn run(args: &Args) -> anyhow::Result<()> {
    let device_id = identity::load_or_create_device_id(&args.device_id_file)?;
    let cfg = config::load(&args.config);
    let sensors = sensors::build_sensors(args.mock);
    mqtt::run(&device_id, TARGET, &cfg.mqtt, sensors)
}

#[cfg(test)]
mod tests {
    use super::*;
    use airalert_controller_core::models::DeviceAnnounce;

    #[test]
    fn device_id_persists() {
        let path = std::env::temp_dir().join(format!("airalert-id-{}", std::process::id()));
        let p = path.to_str().unwrap();
        let _ = std::fs::remove_file(&path);
        let a = identity::load_or_create_device_id(p).unwrap();
        let b = identity::load_or_create_device_id(p).unwrap();
        assert_eq!(a, b, "id must persist across calls");
        assert!(a.starts_with("air-"));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn mock_measurement_has_all_fields() {
        let mut sensors = sensors::build_sensors(true);
        let map = sensor::measure_all(&mut sensors);
        for key in ["pm2_5", "pm10", "co2", "temperature", "humidity"] {
            assert!(map.contains_key(key), "missing {key}");
        }
        let daq: DataAirQuality =
            serde_json::from_value(serde_json::to_value(map).unwrap()).unwrap();
        assert_eq!(daq.co2, 512.0);
    }

    #[test]
    fn announce_serializes_with_wire_names() {
        let announce = DeviceAnnounce {
            device_id: "air-abc".to_string(),
            target: Some("rpi".to_string()),
            firmware: None,
        };
        let json = serde_json::to_string(&announce).unwrap();
        assert!(json.contains("\"deviceId\":\"air-abc\""), "got {json}");
        assert!(
            !json.contains("firmware"),
            "None field must be skipped: {json}"
        );
    }
}
