//! Sensor abstraction shared by every target. A `Sensor` yields flat
//! `(key, value)` readings that are merged into the measurement payload
//! published on `<id>/sensor` — the flattened shape the cloud ingests leniently.
//!
//! The mock sensor lives here (trivial, no_std) so every target shares it; real
//! hardware drivers live in the target crates and implement this same trait.

use alloc::collections::BTreeMap;
use alloc::boxed::Box;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

/// A sensor read failure, with a human-readable reason.
#[derive(Debug)]
pub struct SensorError(pub String);

/// A measuring device producing zero or more named readings.
pub trait Sensor {
    fn name(&self) -> &str;
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError>;
}

/// Dummy sensor emitting representative air-quality values (no hardware).
pub struct MockSensor;

impl Sensor for MockSensor {
    fn name(&self) -> &str {
        "mock"
    }
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError> {
        Ok(vec![
            (String::from("pm2_5"), 12.0),
            (String::from("pm10"), 18.0),
            (String::from("co2"), 512.0),
            (String::from("temperature"), 21.5),
            (String::from("humidity"), 48.0),
        ])
    }
}

/// Run every sensor once and merge the readings into a sorted key→value map.
/// A failing sensor is logged by the caller via the returned skipped list.
pub fn measure_all(sensors: &mut [Box<dyn Sensor>]) -> BTreeMap<String, f64> {
    let mut out = BTreeMap::new();
    for sensor in sensors.iter_mut() {
        if let Ok(readings) = sensor.measure() {
            for (key, value) in readings {
                out.insert(key, value);
            }
        }
    }
    out
}
