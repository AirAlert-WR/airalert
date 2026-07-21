//! Sensor abstraction. A `Sensor` yields flat `(key, value)` readings that are
//! merged into the measurement payload published on `<id>/sensor` — the same
//! flattened shape the Python controller emits and the cloud ingests leniently.
//!
//! Only a mock sensor exists today (no measuring hardware needed). Real drivers
//! (SDS011 PM, SCD41 CO2/T/rH) will implement the same trait behind the `rpi`
//! feature — the gradual migration off the Python target.

use serde_json::{Map, Number, Value};

/// A measuring device producing zero or more named readings.
pub trait Sensor {
    fn name(&self) -> &str;
    fn measure(&mut self) -> anyhow::Result<Vec<(String, f64)>>;
}

/// Dummy sensor emitting representative air-quality values (no hardware).
pub struct MockSensor;

impl Sensor for MockSensor {
    fn name(&self) -> &str {
        "mock"
    }
    fn measure(&mut self) -> anyhow::Result<Vec<(String, f64)>> {
        Ok(vec![
            ("pm2_5".to_string(), 12.0),
            ("pm10".to_string(), 18.0),
            ("co2".to_string(), 512.0),
            ("temperature".to_string(), 21.5),
            ("humidity".to_string(), 48.0),
        ])
    }
}

/// Build the sensor set. Real hardware is only wired under `--rpi`/features;
/// for now every build uses the mock so the controller runs anywhere.
pub fn build_sensors(_mock: bool) -> Vec<Box<dyn Sensor>> {
    vec![Box::new(MockSensor)]
}

/// Run every sensor once and merge the readings into a flat JSON object.
pub fn measure_all(sensors: &mut [Box<dyn Sensor>]) -> Map<String, Value> {
    let mut out = Map::new();
    for sensor in sensors.iter_mut() {
        match sensor.measure() {
            Ok(readings) => {
                for (key, value) in readings {
                    if let Some(num) = Number::from_f64(value) {
                        out.insert(key, Value::Number(num));
                    }
                }
            }
            Err(e) => eprintln!("sensor {}: measure failed: {e}", sensor.name()),
        }
    }
    out
}
