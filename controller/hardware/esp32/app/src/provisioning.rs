//! Wi-Fi provisioning (feature `provisioning`).
//!
//! Credentials are stored in a flash region instead of being baked into the
//! firmware. On boot the controller reads them from flash; if the region is
//! blank it brings up a **SoftAP setup portal** ("airalert-setup"), serves a
//! tiny form, stores the submitted credentials and reboots into station mode.
//!
//! Notes: `CREDS_OFFSET` must point to a free flash region per the device's
//! partition table. The form is minimal (no URL-decoding); the AP is open and
//! the connection is plaintext — fine for a one-off local setup, but a captive-
//! portal redirect and input escaping would harden it.

use alloc::boxed::Box;
use alloc::string::String;

use embassy_executor::Spawner;
use embassy_net::tcp::TcpSocket;
use embassy_net::{Ipv4Address, Ipv4Cidr, Runner, StackResources, StaticConfigV4};
use embassy_time::{Duration, Timer};
use embedded_io_async::Write;
use embedded_storage::{ReadStorage, Storage};
use esp_hal::peripherals::Peripherals;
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

/// Flash offset of the credential blob. MUST be a free region (partition table).
const CREDS_OFFSET: u32 = 0x9000;
const MAGIC: &[u8; 4] = b"AACR";
const SSID_MAX: usize = 32;
const PSK_MAX: usize = 64;
const BLOB_LEN: usize = 4 + 1 + SSID_MAX + 1 + PSK_MAX;

/// Read stored Wi-Fi credentials from flash (leaked to `'static` — they live for
/// the whole run). Returns `None` when the region is blank/invalid.
pub fn read_credentials(flash: &mut FlashStorage) -> Option<(&'static str, &'static str)> {
    let mut buf = [0u8; BLOB_LEN];
    flash.read(CREDS_OFFSET, &mut buf).ok()?;
    if &buf[0..4] != MAGIC {
        return None;
    }
    let ssid_len = buf[4] as usize;
    if ssid_len == 0 || ssid_len > SSID_MAX {
        return None;
    }
    let ssid = core::str::from_utf8(&buf[5..5 + ssid_len]).ok()?;
    let psk_off = 5 + SSID_MAX;
    let psk_len = buf[psk_off] as usize;
    if psk_len > PSK_MAX {
        return None;
    }
    let psk = core::str::from_utf8(&buf[psk_off + 1..psk_off + 1 + psk_len]).ok()?;

    let ssid: &'static str = Box::leak(String::from(ssid).into_boxed_str());
    let psk: &'static str = Box::leak(String::from(psk).into_boxed_str());
    Some((ssid, psk))
}

fn write_credentials(flash: &mut FlashStorage, ssid: &str, psk: &str) -> bool {
    if ssid.is_empty() || ssid.len() > SSID_MAX || psk.len() > PSK_MAX {
        return false;
    }
    let mut buf = [0u8; BLOB_LEN];
    buf[0..4].copy_from_slice(MAGIC);
    buf[4] = ssid.len() as u8;
    buf[5..5 + ssid.len()].copy_from_slice(ssid.as_bytes());
    let psk_off = 5 + SSID_MAX;
    buf[psk_off] = psk.len() as u8;
    buf[psk_off + 1..psk_off + 1 + psk.len()].copy_from_slice(psk.as_bytes());
    flash.write(CREDS_OFFSET, &buf).is_ok()
}

/// Extract `(ssid, psk)` from a `GET /save?ssid=...&psk=...` request line.
fn parse_save(req: &str) -> Option<(&str, &str)> {
    let path = req.lines().next()?.split(' ').nth(1)?;
    let query = path.strip_prefix("/save?")?;
    let (mut ssid, mut psk) = (None, None);
    for kv in query.split('&') {
        if let Some((k, v)) = kv.split_once('=') {
            match k {
                "ssid" => ssid = Some(v),
                "psk" => psk = Some(v),
                _ => {}
            }
        }
    }
    Some((ssid?, psk?))
}

const RESP_FORM: &[u8] = b"HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n\
<h3>AirAlert setup</h3><form action=/save>\
<p>SSID <input name=ssid></p><p>Password <input name=psk type=password></p>\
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
        if let Some((ssid, psk)) = parse_save(req) {
            if write_credentials(&mut flash, ssid, psk) {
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
