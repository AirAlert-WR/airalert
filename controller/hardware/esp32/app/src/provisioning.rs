//! Wi-Fi provisioning portal (feature `provisioning`).
//!
//! The alternative to `cargo xtask esp32 provision` for a blank device: when NVS
//! holds no config, bring up a **SoftAP setup portal** ("airalert-setup"), serve
//! a tiny form, write the submitted config to NVS in the shared
//! `core::device_config` format (the exact bytes the firmware reads back) and
//! reboot into station mode.
//!
//! Notes: the form is minimal (no URL-decoding); the AP is open and the
//! connection is plaintext — fine for a one-off local setup, but a captive-portal
//! redirect and input escaping would harden it. The broker/MQTT fields default to
//! the shared dev credentials when the operator leaves them blank.

use airalert_controller_core::device_config::{encode, DeviceConfigParams};

use embassy_executor::Spawner;
use embassy_net::tcp::TcpSocket;
use embassy_net::{Ipv4Address, Ipv4Cidr, Runner, StackResources, StaticConfigV4};
use embassy_time::{Duration, Timer};
use embedded_io_async::Write;
use embedded_storage::Storage;
use esp_hal::peripherals::Peripherals;

use crate::nvs::NVS_OFFSET;
use esp_hal::rng::Rng;
use esp_hal::timer::systimer::SystemTimer;
use esp_hal::timer::timg::TimerGroup;
use esp_storage::FlashStorage;
use esp_wifi::wifi::{AccessPointConfiguration, Configuration, WifiApDevice, WifiDevice};

macro_rules! mk_static {
    ($t:ty, $val:expr) => {{
        static STATIC_CELL: static_cell::StaticCell<$t> = static_cell::StaticCell::new();
        STATIC_CELL.uninit().write($val)
    }};
}

/// Write the full runtime config to NVS in the shared `core` format (the exact
/// bytes the firmware reads back). Broker/MQTT default to the shared dev
/// credentials when the form leaves them blank. Returns false on an invalid blob.
fn write_config(flash: &mut FlashStorage, ssid: &str, psk: &str, broker: &str) -> bool {
    let (broker_host, broker_port) = match broker.rsplit_once(':') {
        Some((h, p)) => (h, p.parse::<u16>().unwrap_or(1883)),
        None if !broker.is_empty() => (broker, 1883u16),
        None => ("airalert.local", 1883u16),
    };
    let blob = match encode(&DeviceConfigParams {
        ssid,
        psk,
        broker_host,
        broker_port,
        mqtt_username: "airalert-device",
        mqtt_password: "airalert-device-secret",
    }) {
        Some(b) => b,
        None => return false,
    };
    flash.write(NVS_OFFSET, &blob).is_ok()
}

/// Extract `(ssid, psk, broker)` from a `GET /save?ssid=...&psk=...&broker=...`
/// request line. Broker is optional (defaults applied on write).
fn parse_save(req: &str) -> Option<(&str, &str, &str)> {
    let path = req.lines().next()?.split(' ').nth(1)?;
    let query = path.strip_prefix("/save?")?;
    let (mut ssid, mut psk, mut broker) = (None, None, "");
    for kv in query.split('&') {
        if let Some((k, v)) = kv.split_once('=') {
            match k {
                "ssid" => ssid = Some(v),
                "psk" => psk = Some(v),
                "broker" => broker = v,
                _ => {}
            }
        }
    }
    Some((ssid?, psk?, broker))
}

const RESP_FORM: &[u8] = b"HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n\
<h3>AirAlert setup</h3><form action=/save>\
<p>SSID <input name=ssid></p><p>Password <input name=psk type=password></p>\
<p>Broker (host[:port]) <input name=broker></p>\
<button>Save &amp; reboot</button></form>";
const RESP_SAVED: &[u8] =
    b"HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\nSaved. Rebooting into station mode\xE2\x80\xA6";

/// Bring up the SoftAP setup portal, store submitted credentials and reboot.
/// Never returns (reboots on success).
pub async fn run_portal(spawner: Spawner, peripherals: Peripherals, mut flash: FlashStorage) -> ! {
    let timg0 = TimerGroup::new(peripherals.TIMG0);
    let rng = Rng::new(peripherals.RNG);
    let wifi_ctrl = &*mk_static!(
        esp_wifi::EspWifiController<'static>,
        esp_wifi::init(timg0.timer0, rng, peripherals.RADIO_CLK).unwrap()
    );
    let (device, mut controller) =
        esp_wifi::wifi::new_with_mode(wifi_ctrl, peripherals.WIFI, WifiApDevice).unwrap();
    controller
        .set_configuration(&Configuration::AccessPoint(AccessPointConfiguration {
            ssid: "airalert-setup".try_into().unwrap(),
            ..Default::default()
        }))
        .unwrap();
    controller.start_async().await.unwrap();

    let systimer = SystemTimer::new(peripherals.SYSTIMER);
    esp_hal_embassy::init(systimer.alarm0);

    let config = embassy_net::Config::ipv4_static(StaticConfigV4 {
        address: Ipv4Cidr::new(Ipv4Address::new(192, 168, 4, 1), 24),
        gateway: None,
        dns_servers: Default::default(),
    });
    let (stack, runner) = embassy_net::new(
        device,
        config,
        mk_static!(StackResources<3>, StackResources::new()),
        1234,
    );
    spawner.spawn(ap_net_task(runner)).ok();

    esp_println::println!("provisioning: join 'airalert-setup', open http://192.168.4.1/");

    let mut rx = [0u8; 1024];
    let mut tx = [0u8; 2048];
    loop {
        let mut socket = TcpSocket::new(stack, &mut rx, &mut tx);
        if socket.accept(80).await.is_err() {
            continue;
        }
        let mut buf = [0u8; 1024];
        let n = match socket.read(&mut buf).await {
            Ok(n) if n > 0 => n,
            _ => {
                socket.close();
                continue;
            }
        };
        let req = core::str::from_utf8(&buf[..n]).unwrap_or("");
        if let Some((ssid, psk, broker)) = parse_save(req) {
            if write_config(&mut flash, ssid, psk, broker) {
                let _ = socket.write_all(RESP_SAVED).await;
                let _ = socket.flush().await;
                Timer::after(Duration::from_millis(500)).await;
                esp_hal::reset::software_reset();
            }
        }
        let _ = socket.write_all(RESP_FORM).await;
        let _ = socket.flush().await;
        socket.close();
        Timer::after(Duration::from_millis(50)).await;
    }
}

#[embassy_executor::task]
async fn ap_net_task(mut runner: Runner<'static, WifiDevice<'static, WifiApDevice>>) {
    runner.run().await
}
