//! Real esp32 sensor drivers (feature `esp32-sensors`), over esp-hal I2C/UART.
//! They implement the same `airalert-controller-core` `Sensor` trait as the Pi
//! drivers — one abstraction, hardware-specific transports.
//!
//! Wiring (esp32-c3 defaults): SCD41 on I2C0 (SDA=GPIO8, SCL=GPIO9); SDS011 on
//! UART1 (RX=GPIO20, TX=GPIO21). Adjust the pins in `build` for your board.

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use airalert_controller_core::sensor::{Sensor, SensorError};
use esp_hal::delay::Delay;
use esp_hal::gpio::GpioPin;
use esp_hal::i2c::master::{Config as I2cConfig, I2c};
use esp_hal::peripherals::{I2C0, UART1};
use esp_hal::uart::{Config as UartConfig, Uart};
use esp_hal::Blocking;
use scd4x::Scd4x;

/// Build the real hardware sensor set from the sensor peripherals.
pub fn build(
    i2c0: I2C0,
    sda: GpioPin<8>,
    scl: GpioPin<9>,
    uart1: UART1,
    rx: GpioPin<20>,
    tx: GpioPin<21>,
) -> Vec<Box<dyn Sensor>> {
    let i2c = I2c::new(i2c0, I2cConfig::default())
        .unwrap()
        .with_sda(sda)
        .with_scl(scl);
    let uart = Uart::new(uart1, UartConfig::default())
        .unwrap()
        .with_rx(rx)
        .with_tx(tx);
    vec![Box::new(Sds011 { uart }), Box::new(Scd41::new(i2c))]
}

/// SCD41 CO2/temperature/humidity over I2C. Runs in periodic mode (a fresh
/// sample every ~5 s); `measure()` reads the latest ready sample (fast, non-
/// blocking), so it fits the synchronous trait without stalling the executor.
struct Scd41 {
    sensor: Scd4x<I2c<'static, Blocking>, Delay>,
}

impl Scd41 {
    fn new(i2c: I2c<'static, Blocking>) -> Self {
        let mut sensor = Scd4x::new(i2c, Delay::new());
        sensor.wake_up();
        let _ = sensor.stop_periodic_measurement();
        let _ = sensor.reinit();
        let _ = sensor.start_periodic_measurement();
        Self { sensor }
    }
}

impl Sensor for Scd41 {
    fn name(&self) -> &str {
        "scd41"
    }
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError> {
        match self.sensor.data_ready_status() {
            Ok(true) => {
                let d = self
                    .sensor
                    .measurement()
                    .map_err(|e| SensorError(format!("scd41 read: {e:?}")))?;
                Ok(vec![
                    (String::from("co2"), d.co2 as f64),
                    (String::from("temperature"), d.temperature as f64),
                    (String::from("humidity"), d.humidity as f64),
                ])
            }
            _ => Err(SensorError(String::from("scd41: no fresh sample yet"))),
        }
    }
}

/// SDS011 PM2.5/PM10 over UART, reading the sensor's 10-byte report frames
/// (same framing as the Pi driver).
struct Sds011 {
    uart: Uart<'static, Blocking>,
}

impl Sensor for Sds011 {
    fn name(&self) -> &str {
        "sds011"
    }
    fn measure(&mut self) -> Result<Vec<(String, f64)>, SensorError> {
        let read = |uart: &mut Uart<'static, Blocking>, buf: &mut [u8]| {
            uart.read_bytes(buf)
                .map_err(|e| SensorError(format!("sds011: {e:?}")))
        };
        let mut byte = [0u8; 1];
        for _ in 0..256 {
            read(&mut self.uart, &mut byte)?;
            if byte[0] != 0xAA {
                continue;
            }
            read(&mut self.uart, &mut byte)?;
            if byte[0] != 0xC0 {
                continue;
            }
            let mut buf = [0u8; 8]; // PM(4) + ID(2) + checksum(1) + tail 0xAB
            read(&mut self.uart, &mut buf)?;
            let checksum = buf[0..6].iter().fold(0u8, |a, &b| a.wrapping_add(b));
            if buf[7] != 0xAB || checksum != buf[6] {
                continue;
            }
            let pm2_5 = u16::from_le_bytes([buf[0], buf[1]]) as f64 / 10.0;
            let pm10 = u16::from_le_bytes([buf[2], buf[3]]) as f64 / 10.0;
            return Ok(vec![
                (String::from("pm2_5"), pm2_5),
                (String::from("pm10"), pm10),
            ]);
        }
        Err(SensorError(String::from("sds011: no valid frame")))
    }
}
