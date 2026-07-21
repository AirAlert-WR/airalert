//! Raspberry Pi sensor wiring. The `Sensor` trait and the mock live in
//! `airalert-controller-core` (shared across targets); this module builds the
//! sensor set and, under the `rpi` feature, adds the real hardware drivers.

#[cfg(feature = "rpi")]
mod scd41;
#[cfg(feature = "rpi")]
mod sds011;

use airalert_controller_core::sensor::{MockSensor, Sensor};

/// Build the sensor set. With the `rpi` feature and without `--mock`, real
/// hardware is used (falling back to the mock if init fails); otherwise every
/// build uses the mock so the controller runs anywhere.
pub fn build_sensors(mock: bool) -> Vec<Box<dyn Sensor>> {
    #[cfg(feature = "rpi")]
    if !mock {
        match real_sensors() {
            Ok(sensors) => return sensors,
            Err(e) => eprintln!("sensors: hardware init failed ({}); using mock", e.0),
        }
    }
    let _ = mock;
    vec![Box::new(MockSensor)]
}

/// The real hardware sensor set (SDS011 on serial, SCD41 on I2C).
#[cfg(feature = "rpi")]
fn real_sensors() -> Result<Vec<Box<dyn Sensor>>, airalert_controller_core::sensor::SensorError> {
    Ok(vec![
        Box::new(sds011::Sds011::open("/dev/ttyUSB0")?),
        Box::new(scd41::Scd41::open("/dev/i2c-1")?),
    ])
}
