//! MQTT layer (registration model). Drives the connection loop with rumqttc and
//! the shared `airalert-controller-core` contract (topics + payloads).
//!
//! On connect the controller announces itself on the shared registration topic,
//! marks a retained online status (offline via the MQTT last will), subscribes
//! to its task topic and performs an initial measurement. A `sensor` task
//! triggers a fresh measurement published on `<id>/sensor`.

use std::time::Duration;

use airalert_controller_core::contract::{
    self, DEVICE_OFFLINE, DEVICE_ONLINE, REGISTRATION_TOPIC, TASK_SENSOR,
};
use airalert_controller_core::models::TaskCommand;
use airalert_controller_core::sensor::{measure_all, Sensor};
use rumqttc::{Client, Event, Incoming, LastWill, MqttOptions, QoS, Transport};

use crate::config::BrokerConfig;

/// Connect and run the controller's MQTT loop (blocking).
pub fn run(
    device_id: &str,
    target: &str,
    cfg: &BrokerConfig,
    mut sensors: Vec<Box<dyn Sensor>>,
) -> anyhow::Result<()> {
    let status_topic = contract::status_topic(device_id);
    let task_topic = contract::task_topic(device_id);
    let sensor_topic = contract::sensor_topic(device_id);

    let mut opts = MqttOptions::new(device_id, &cfg.host, cfg.port);
    opts.set_keep_alive(Duration::from_secs(30));
    if !cfg.username.is_empty() {
        opts.set_credentials(cfg.username.clone(), cfg.password.clone());
    }
    // Last will: the broker publishes our retained status offline if we drop.
    opts.set_last_will(LastWill::new(
        status_topic.clone(),
        DEVICE_OFFLINE,
        QoS::AtLeastOnce,
        true,
    ));
    if cfg.use_tls {
        opts.set_transport(Transport::tls_with_default_config());
    }

    let (client, mut connection) = Client::new(opts, 10);

    for notification in connection.iter() {
        match notification {
            Ok(Event::Incoming(Incoming::ConnAck(_))) => {
                eprintln!("mqtt: connected as {device_id}");
                announce(&client, device_id, target)?;
                client.publish(
                    status_topic.clone(),
                    QoS::AtLeastOnce,
                    true,
                    DEVICE_ONLINE.as_bytes().to_vec(),
                )?;
                client.subscribe(task_topic.clone(), QoS::AtLeastOnce)?;
                publish_measurement(&client, &sensor_topic, &mut sensors)?;
            }
            Ok(Event::Incoming(Incoming::Publish(p))) if p.topic == task_topic => {
                match serde_json::from_slice::<TaskCommand>(&p.payload) {
                    Ok(cmd) if cmd.name == TASK_SENSOR => {
                        publish_measurement(&client, &sensor_topic, &mut sensors)?;
                    }
                    Ok(cmd) => eprintln!("mqtt: ignoring unknown task '{}'", cmd.name),
                    Err(e) => eprintln!("mqtt: invalid task payload: {e}"),
                }
            }
            Ok(_) => {}
            Err(e) => {
                eprintln!("mqtt: connection error: {e}; retrying");
                std::thread::sleep(Duration::from_secs(3));
            }
        }
    }
    Ok(())
}

/// Publish a `DeviceAnnounce` so the cloud lists this device as available.
fn announce(client: &Client, device_id: &str, target: &str) -> anyhow::Result<()> {
    let payload = serde_json::to_vec(&contract::announce(device_id, target))?;
    client.publish(REGISTRATION_TOPIC, QoS::AtLeastOnce, false, payload)?;
    eprintln!("mqtt: announced device {device_id}");
    Ok(())
}

/// Measure once and publish the flattened readings on `<id>/sensor`.
fn publish_measurement(
    client: &Client,
    topic: &str,
    sensors: &mut [Box<dyn Sensor>],
) -> anyhow::Result<()> {
    let readings = measure_all(sensors);
    let payload = serde_json::to_vec(&readings)?;
    client.publish(topic.to_string(), QoS::AtLeastOnce, false, payload)?;
    Ok(())
}
