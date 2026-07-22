//! SDS011 particulate-matter sensor (PM2.5 / PM10) over a USB serial link.
//!
//! In its default active reporting mode the sensor streams a 10-byte report
//! frame roughly once a second:
//!
//! ```text
//! AA C0 PM25_L PM25_H PM10_L PM10_H ID1 ID2 CHECKSUM AB
//! ```
//!
//! where each PM value is a little-endian u16 in 0.1 µg/m³, and CHECKSUM is the
//! low byte of the sum of the six data bytes (PM + ID). We read the next valid
//! frame — mirroring the Python `SensorSDS011`.

use std::time::Duration;

use airalert_controller_core::sensor::{Sensor, SensorError};

pub struct Sds011 {
    port: Box<dyn serialport::SerialPort>,
}

impl Sds011 {
    /// Open the serial port (9600 8N1, the SDS011's fixed line settings).
    pub fn open(path: &str) -> Result<Self, SensorError> {
        let port = serialport::new(path, 9600)
            .timeout(Duration::from_secs(2))
            .open()
            .map_err(|e| SensorError(format!("SDS011 open {path}: {e}")))?;
        Ok(Self { port })
    }

    /// Read the next valid report frame, returning `(pm2_5, pm10)` in µg/m³.
    fn read_frame(&mut self) -> Result<(f64, f64), SensorError> {
        let read = |port: &mut dyn serialport::SerialPort, buf: &mut [u8]| {
            port.read_exact(buf)
                .map_err(|e| SensorError(format!("SDS011 read: {e}")))
        };
        let mut byte = [0u8; 1];
        // Bounded scan for the AA C0 header, then the 8 remaining bytes.
        for _ in 0..256 {
            read(&mut *self.port, &mut byte)?;
            if byte[0] != 0xAA {
                continue;
            }
            read(&mut *self.port, &mut byte)?;
            if byte[0] != 0xC0 {
                continue;
            }
            let mut buf = [0u8; 8]; // PM(4) + ID(2) + checksum(1) + tail 0xAB
            read(&mut *self.port, &mut buf)?;

            let checksum = buf[0..6].iter().fold(0u8, |a, &b| a.wrapping_add(b));
            if buf[7] != 0xAB || checksum != buf[6] {
                continue; // corrupt frame — keep scanning
            }
            let pm2_5 = u16::from_le_bytes([buf[0], buf[1]]) as f64 / 10.0;
            let pm10 = u16::from_le_bytes([buf[2], buf[3]]) as f64 / 10.0;
            return Ok((pm2_5, pm10));
        }
        Err(SensorError(
            "SDS011: no valid frame within scan window".to_string(),
        ))
    }
}

impl Sensor for Sds011 {
    fn name(&self) -> &str {
        "sds011"
    }
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError> {
        let (pm2_5, pm10) = self.read_frame()?;
        Ok(vec![
            ("pm2_5".to_string(), pm2_5),
            ("pm10".to_string(), pm10),
        ])
    }
}
