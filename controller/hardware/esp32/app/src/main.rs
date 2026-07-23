//! AirAlert IoT controller — ESP32-C3/C6 target (no_std, Embassy).
//!
//! Bare-metal firmware sharing the exact same `airalert-controller-core` as the
//! Raspberry Pi target (generated wire types, MQTT contract, sensor abstraction).
//! One core, two runtimes.
//!
//! Runtime: `esp-hal` + Embassy on RISC-V (`riscv32imc-unknown-none-elf`, native
//! upstream Rust — no vendor toolchain fork). Wi-Fi via `esp-wifi` + `embassy-net`,
//! MQTT via `rust-mqtt`. The device id is derived from the eFuse MAC (inherently
//! stable + unique, no flash writes). Wi-Fi/broker settings are read from NVS at
//! runtime (`nvs.rs`) — the device needs Wi-Fi before it has a network, so config
//! is provisioned into flash rather than fetched; `config.rs` is a dev fallback.
//!
//! Registration model, identical to the Pi: announce on connect, retained
//! online/offline status (offline via the MQTT last will), subscribe to the task
//! topic, publish measurements on `<id>/sensor`.
#![no_std]
#![no_main]

extern crate alloc;

#[cfg(feature = "dev-fallback")]
mod config;
mod nvs;
#[cfg(feature = "provisioning")]
mod provisioning;
#[cfg(feature = "esp32-sensors")]
mod sensors;

use alloc::boxed::Box;
use alloc::format;
use alloc::vec::Vec;

use airalert_controller_core::contract::{
    self, DEVICE_OFFLINE, DEVICE_ONLINE, REGISTRATION_TOPIC, TASK_SENSOR,
};
use airalert_controller_core::device_config::DeviceConfig;
use airalert_controller_core::models::{DataAirQuality, TaskCommand};
use airalert_controller_core::sensor::{self, Sensor};
use embassy_executor::Spawner;
use embassy_futures::select::{select, Either};
use embassy_net::dns::DnsQueryType;
use embassy_net::tcp::TcpSocket;
use embassy_net::{IpEndpoint, Runner, StackResources};
use embassy_time::{Duration, Timer};
use esp_backtrace as _;
use esp_hal::efuse::Efuse;
use esp_hal::rng::Rng;
use esp_hal::timer::systimer::SystemTimer;
use esp_hal::timer::timg::TimerGroup;
use esp_wifi::wifi::{
    ClientConfiguration, Configuration, WifiController, WifiDevice, WifiEvent, WifiStaDevice,
    WifiState,
};
use rust_mqtt::client::client::MqttClient;
use rust_mqtt::client::client_config::{ClientConfig, MqttVersion};
use rust_mqtt::packet::v5::publish_packet::QualityOfService;
use rust_mqtt::utils::rng_generator::CountingRng;

/// Controller target reported in the registration announce.
const TARGET: &str = "esp32";
/// Measurement interval until the cloud-assigned slot interval is wired in.
const MEASURE_INTERVAL: Duration = Duration::from_secs(15);

macro_rules! mk_static {
    ($t:ty, $val:expr) => {{
        static STATIC_CELL: static_cell::StaticCell<$t> = static_cell::StaticCell::new();
        STATIC_CELL.uninit().write($val)
    }};
}

#[esp_hal_embassy::main]
async fn main(spawner: Spawner) {
    let peripherals = esp_hal::init(esp_hal::Config::default());
    #[cfg(not(feature = "tls"))]
    esp_alloc::heap_allocator!(72 * 1024);
    #[cfg(feature = "tls")]
    esp_alloc::heap_allocator!(110 * 1024); // headroom for the TLS record buffers

    // Stable, unique device id from the eFuse MAC — no persistence needed.
    let mac = Efuse::read_base_mac_address();
    let device_id = format!(
        "air-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]
    );

    // Runtime configuration: read from NVS/flash first (the primary source, set
    // by `cargo xtask esp32 provision`). If the flash is blank, fall back to the
    // compile-time dev config (feature `dev-fallback`), else bring up the setup
    // portal (feature `provisioning`) or idle. One firmware, config from NVS.
    let mut flash = esp_storage::FlashStorage::new();
    let cfg = nvs::read_config(&mut flash);
    #[cfg(feature = "dev-fallback")]
    let cfg = cfg.or_else(|| Some(config::fallback_config()));

    match cfg {
        Some(cfg) => {
            // Leak to `'static`: the config lives for the whole run.
            let cfg: &'static DeviceConfig = Box::leak(Box::new(cfg));
            run_station(spawner, peripherals, device_id, cfg).await;
        }
        None => {
            #[cfg(feature = "provisioning")]
            provisioning::run_portal(spawner, peripherals, flash).await;
            #[cfg(not(feature = "provisioning"))]
            {
                esp_println::println!(
                    "no config in NVS; provision it (cargo xtask esp32 provision) or build with dev-fallback"
                );
                loop {
                    Timer::after(Duration::from_secs(60)).await;
                }
            }
        }
    }
}

/// Run the controller in station mode with the given Wi-Fi credentials.
/// Never returns (ends in the reconnect loop).
async fn run_station(
    spawner: Spawner,
    peripherals: esp_hal::peripherals::Peripherals,
    device_id: alloc::string::String,
    cfg: &'static DeviceConfig,
) -> ! {
    // Wi-Fi + network stack.
    let timg0 = TimerGroup::new(peripherals.TIMG0);
    let mut rng = Rng::new(peripherals.RNG);
    let wifi_ctrl = &*mk_static!(
        esp_wifi::EspWifiController<'static>,
        esp_wifi::init(timg0.timer0, rng, peripherals.RADIO_CLK).unwrap()
    );
    let (device, controller) =
        esp_wifi::wifi::new_with_mode(wifi_ctrl, peripherals.WIFI, WifiStaDevice).unwrap();

    let systimer = SystemTimer::new(peripherals.SYSTIMER);
    esp_hal_embassy::init(systimer.alarm0);

    let seed = ((rng.random() as u64) << 32) | rng.random() as u64;
    let (stack, runner) = embassy_net::new(
        device,
        embassy_net::Config::dhcpv4(Default::default()),
        mk_static!(StackResources<4>, StackResources::new()),
        seed,
    );
    spawner
        .spawn(connection(controller, cfg.ssid.as_str(), cfg.psk.as_str()))
        .ok();
    spawner.spawn(net_task(runner)).ok();

    // Wait for the link + DHCP lease.
    loop {
        if stack.is_link_up() && stack.config_v4().is_some() {
            break;
        }
        Timer::after(Duration::from_millis(500)).await;
    }
    esp_println::println!("net up, device {device_id}");

    let status_topic = contract::status_topic(&device_id);
    let task_topic = contract::task_topic(&device_id);
    let sensor_topic = contract::sensor_topic(&device_id);

    // Real hardware sensors (feature `esp32-sensors`) or the shared mock.
    #[cfg(feature = "esp32-sensors")]
    let mut sensors: Vec<Box<dyn Sensor>> = sensors::build(
        peripherals.I2C0,
        peripherals.GPIO8,
        peripherals.GPIO9,
        peripherals.UART1,
        peripherals.GPIO20,
        peripherals.GPIO21,
    );
    #[cfg(not(feature = "esp32-sensors"))]
    let mut sensors: Vec<Box<dyn Sensor>> =
        alloc::vec![Box::new(airalert_controller_core::sensor::MockSensor)];

    // Reconnect loop: a dropped broker connection restarts the whole session.
    loop {
        if let Err(e) = session(
            stack,
            rng,
            cfg,
            &device_id,
            &status_topic,
            &task_topic,
            &sensor_topic,
            &mut sensors,
        )
        .await
        {
            esp_println::println!("mqtt session ended ({e:?}); retrying");
            Timer::after(Duration::from_secs(5)).await;
        }
    }
}

/// One full MQTT session: connect the transport (plaintext or TLS), then serve.
async fn session(
    stack: embassy_net::Stack<'_>,
    rng: Rng,
    dev: &DeviceConfig,
    device_id: &str,
    status_topic: &str,
    task_topic: &str,
    sensor_topic: &str,
    sensors: &mut [Box<dyn Sensor>],
) -> Result<(), rust_mqtt::packet::v5::reason_codes::ReasonCode> {
    use rust_mqtt::packet::v5::reason_codes::ReasonCode;
    let _ = rng; // used only with the `tls` feature

    // Resolve the broker and open a TCP socket (endpoint from the runtime config).
    let addrs = stack
        .dns_query(&dev.broker_host, DnsQueryType::A)
        .await
        .map_err(|_| ReasonCode::NetworkError)?;
    let addr = *addrs.first().ok_or(ReasonCode::NetworkError)?;

    let mut rx = [0u8; 1536];
    let mut tx = [0u8; 1536];
    let mut socket = TcpSocket::new(stack, &mut rx, &mut tx);
    socket
        .connect(IpEndpoint::new(addr, dev.broker_port))
        .await
        .map_err(|_| ReasonCode::NetworkError)?;

    // MQTT client config. The last will marks us offline (retained) if we drop.
    let mut cfg = ClientConfig::<5, CountingRng>::new(MqttVersion::MQTTv5, CountingRng(20000));
    cfg.add_client_id(device_id);
    cfg.add_username(&dev.mqtt_username);
    cfg.add_password(&dev.mqtt_password);
    cfg.add_will(status_topic, DEVICE_OFFLINE.as_bytes(), true);
    cfg.max_packet_size = 512;

    let mut rb = [0u8; 1024];
    let mut wb = [0u8; 1024];

    #[cfg(not(feature = "tls"))]
    {
        let mut client = MqttClient::new(socket, &mut wb, 1024, &mut rb, 1024, cfg);
        client.connect_to_broker().await?;
        serve(
            &mut client,
            device_id,
            status_topic,
            task_topic,
            sensor_topic,
            sensors,
        )
        .await
    }
    #[cfg(feature = "tls")]
    {
        use embedded_tls::{Aes128GcmSha256, NoVerify, TlsConfig, TlsConnection, TlsContext};
        // Record buffers are large; keep them off the stack.
        let mut read_rec = Box::new([0u8; 16384]);
        let mut write_rec = Box::new([0u8; 16384]);
        let tls_config = TlsConfig::new().with_server_name(&dev.broker_host);
        let mut tls: TlsConnection<_, Aes128GcmSha256> =
            TlsConnection::new(socket, read_rec.as_mut_slice(), write_rec.as_mut_slice());
        let mut tls_rng = TlsRng(rng);
        tls.open::<TlsRng, NoVerify>(TlsContext::new(&tls_config, &mut tls_rng))
            .await
            .map_err(|_| ReasonCode::NetworkError)?;
        let mut client = MqttClient::new(tls, &mut wb, 1024, &mut rb, 1024, cfg);
        client.connect_to_broker().await?;
        serve(
            &mut client,
            device_id,
            status_topic,
            task_topic,
            sensor_topic,
            sensors,
        )
        .await
    }
}

/// Announce, then serve tasks / periodic measurements over an established client.
/// Generic over the transport (plaintext TCP or TLS).
async fn serve<T, const N: usize>(
    client: &mut MqttClient<'_, T, N, CountingRng>,
    device_id: &str,
    status_topic: &str,
    task_topic: &str,
    sensor_topic: &str,
    sensors: &mut [Box<dyn Sensor>],
) -> Result<(), rust_mqtt::packet::v5::reason_codes::ReasonCode>
where
    T: embedded_io_async::Read + embedded_io_async::Write,
{
    // Announce + retained online status, then subscribe to our task topic.
    let mut abuf = [0u8; 128];
    if let Ok(n) = serde_json_core::to_slice(&contract::announce(device_id, TARGET), &mut abuf) {
        client
            .send_message(
                REGISTRATION_TOPIC,
                &abuf[..n],
                QualityOfService::QoS1,
                false,
            )
            .await?;
    }
    client
        .send_message(
            status_topic,
            DEVICE_ONLINE.as_bytes(),
            QualityOfService::QoS1,
            true,
        )
        .await?;
    client.subscribe_to_topic(task_topic).await?;
    esp_println::println!("registered {device_id}");

    publish_measurement(client, sensor_topic, sensors).await?;
    loop {
        match select(Timer::after(MEASURE_INTERVAL), client.receive_message()).await {
            Either::First(()) => {
                publish_measurement(client, sensor_topic, sensors).await?;
            }
            Either::Second(msg) => {
                let (topic, payload) = msg?;
                if topic == task_topic {
                    if let Ok((cmd, _)) = serde_json_core::from_slice::<TaskCommand>(payload) {
                        if cmd.name == TASK_SENSOR {
                            publish_measurement(client, sensor_topic, sensors).await?;
                        }
                    }
                }
            }
        }
    }
}

/// The esp32 hardware RNG is a true RNG while the radio is active, so treating
/// it as `CryptoRng` (required by embedded-tls) is valid here.
#[cfg(feature = "tls")]
struct TlsRng(Rng);
#[cfg(feature = "tls")]
impl rand_core::RngCore for TlsRng {
    fn next_u32(&mut self) -> u32 {
        self.0.next_u32()
    }
    fn next_u64(&mut self) -> u64 {
        self.0.next_u64()
    }
    fn fill_bytes(&mut self, dest: &mut [u8]) {
        self.0.fill_bytes(dest)
    }
    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), rand_core::Error> {
        self.0.try_fill_bytes(dest)
    }
}
#[cfg(feature = "tls")]
impl rand_core::CryptoRng for TlsRng {}

/// Measure once and publish the flattened readings on `<id>/sensor`.
async fn publish_measurement<T, const N: usize>(
    client: &mut MqttClient<'_, T, N, CountingRng>,
    sensor_topic: &str,
    sensors: &mut [Box<dyn Sensor>],
) -> Result<(), rust_mqtt::packet::v5::reason_codes::ReasonCode>
where
    T: embedded_io_async::Read + embedded_io_async::Write,
{
    let readings = sensor::measure_all(sensors);
    let daq = DataAirQuality {
        pm2_5: *readings.get("pm2_5").unwrap_or(&0.0),
        pm10: *readings.get("pm10").unwrap_or(&0.0),
        co2: *readings.get("co2").unwrap_or(&0.0),
        temperature: *readings.get("temperature").unwrap_or(&0.0),
        humidity: *readings.get("humidity").unwrap_or(&0.0),
    };
    let mut buf = [0u8; 256];
    if let Ok(n) = serde_json_core::to_slice(&daq, &mut buf) {
        client
            .send_message(sensor_topic, &buf[..n], QualityOfService::QoS1, false)
            .await?;
    }
    Ok(())
}

#[embassy_executor::task]
async fn connection(
    mut controller: WifiController<'static>,
    ssid: &'static str,
    psk: &'static str,
) {
    loop {
        if esp_wifi::wifi::wifi_state() == WifiState::StaConnected {
            controller.wait_for_event(WifiEvent::StaDisconnected).await;
            Timer::after(Duration::from_millis(5000)).await;
        }
        if !matches!(controller.is_started(), Ok(true)) {
            let client_config = Configuration::Client(ClientConfiguration {
                ssid: ssid.try_into().unwrap(),
                password: psk.try_into().unwrap(),
                ..Default::default()
            });
            controller.set_configuration(&client_config).unwrap();
            controller.start_async().await.unwrap();
        }
        if let Err(_e) = controller.connect_async().await {
            Timer::after(Duration::from_millis(5000)).await;
        }
    }
}

#[embassy_executor::task]
async fn net_task(mut runner: Runner<'static, WifiDevice<'static, WifiStaDevice>>) {
    runner.run().await
}
