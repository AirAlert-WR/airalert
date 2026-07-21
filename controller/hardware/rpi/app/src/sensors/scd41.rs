//! SCD41 CO2 / temperature / humidity sensor over I2C.
//!
//! Uses single-shot measurements (like the Python `SensorSCD41`): trigger a
//! measurement, wait the sensor's ~5 s conversion time, then read CO2 (ppm),
//! temperature (°C) and relative humidity (%RH).

use embedded_hal::delay::DelayNs;
use linux_embedded_hal::{Delay, I2cdev};
use scd4x::Scd4x;

use airalert_controller_core::sensor::{Sensor, SensorError};

/// Conversion time the SCD41 needs after a single-shot trigger.
const MEASURE_DELAY_MS: u32 = 5000;

pub struct Scd41 {
    sensor: Scd4x<I2cdev, Delay>,
}

impl Scd41 {
    /// Open the I2C device and put the sensor into a known idle state.
    pub fn open(path: &str) -> Result<Self, SensorError> {
        let dev = I2cdev::new(path).map_err(|e| SensorError(format!("SCD41 open {path}: {e}")))?;
        let mut sensor = Scd4x::new(dev, Delay);
        sensor.wake_up();
        // Ignore errors here: the sensor may already be idle after power-on.
        let _ = sensor.stop_periodic_measurement();
        sensor
            .reinit()
            .map_err(|e| SensorError(format!("SCD41 reinit: {e:?}")))?;
        Ok(Self { sensor })
    }
}

impl Sensor for Scd41 {
    fn name(&self) -> &str {
        "scd41"
    }
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError> {
        self.sensor
            .measure_single_shot()
            .map_err(|e| SensorError(format!("SCD41 trigger: {e:?}")))?;
        Delay.delay_ms(MEASURE_DELAY_MS);
        let data = self
            .sensor
            .measurement()
            .map_err(|e| SensorError(format!("SCD41 read: {e:?}")))?;
        Ok(vec![
            ("co2".to_string(), data.co2 as f64),
            ("temperature".to_string(), data.temperature as f64),
            ("humidity".to_string(), data.humidity as f64),
        ])
    }
}
