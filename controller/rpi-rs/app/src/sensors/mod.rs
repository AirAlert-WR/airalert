//! Sensor abstraction. A `Sensor` yields flat `(key, value)` readings that are
//! merged into the measurement payload published on `<id>/sensor` — the same
//! flattened shape the Python controller emits and the cloud ingests leniently.
//!
//! Every build has the mock sensor. The `rpi` feature adds the real hardware
//! drivers (SDS011 PM over serial, SCD41 CO2/T/rH over I2C), which implement the
//! same trait — the gradual migration off the Python target.

#[cfg(feature = "rpi")]
mod scd41;
#[cfg(feature = "rpi")]
mod sds011;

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

/// Build the sensor set. With the `rpi` feature and without `--mock`, real
/// hardware is used (falling back to the mock if init fails); otherwise every
/// build uses the mock so the controller runs anywhere.
pub fn build_sensors(mock: bool) -> Vec<Box<dyn Sensor>> {
    #[cfg(feature = "rpi")]
    if !mock {
        match real_sensors() {
            Ok(sensors) => return sensors,
            Err(e) => eprintln!("sensors: hardware init failed ({e}); using mock"),
        }
    }
    let _ = mock;
    vec![Box::new(MockSensor)]
}

/// The real hardware sensor set (SDS011 on serial, SCD41 on I2C).
#[cfg(feature = "rpi")]
fn real_sensors() -> anyhow::Result<Vec<Box<dyn Sensor>>> {
    Ok(vec![
        Box::new(sds011::Sds011::open("/dev/ttyUSB0")?),
        Box::new(scd41::Scd41::open("/dev/i2c-1")?),
    ])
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
