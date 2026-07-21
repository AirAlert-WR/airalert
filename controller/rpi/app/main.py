import argparse
import json
import logging
import time

from src.utils.configuration import AbstractConfigurable, GlobalConfiguration
from src.utils.identity import DEFAULT_ID_FILE, load_or_create_device_id

from src.mqtt import MQTTManager
from src.mqttTasks.base import AbstractMQTTTask
from src.mqttTasks.sensors import SensorManager
from src.mqttTasks.sensorDevices.base import AbstractSensorDevice
from src.mqttTasks.sensorDevices.sds011 import SensorSDS011
from src.mqttTasks.sensorDevices.scd41 import SensorSCD41

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s (%(name)s): %(message)s",
)


def parse_args() -> argparse.Namespace:
    """
    Uniform controller flags (see controller/contract.md — every target,
    regardless of language, accepts the same external interface).
    """
    parser = argparse.ArgumentParser(description="AirAlert IoT controller (Raspberry Pi target)")
    parser.add_argument(
        "--mock", action="store_true",
        help="Force dummy sensors (no measuring hardware required).",
    )
    parser.add_argument(
        "--selftest", action="store_true",
        help="Run one local measurement cycle, print the result as JSON, and exit "
             "(no cloud/broker connection). Implies --mock.",
    )
    parser.add_argument(
        "--config", default="config.toml",
        help="Path to the broker-bootstrap config file (default: config.toml).",
    )
    parser.add_argument(
        "--device-id-file", default=DEFAULT_ID_FILE,
        help=f"Path the self-assigned device id is persisted at "
             f"(default: {DEFAULT_ID_FILE}).",
    )
    return parser.parse_args()


def build_sensors(is_mock: bool) -> list[AbstractSensorDevice]:
    return [
        SensorSCD41(is_dummy=is_mock),
        SensorSDS011(is_dummy=is_mock),
    ]


def run_selftest() -> None:
    """Exercise the sensor pipeline locally, without any cloud connection."""
    manager = SensorManager(build_sensors(is_mock=True))
    manager.perform_measuring()
    print(json.dumps(manager.data))


#: Controller target reported in the registration announce.
TARGET = "rpi"


def run(config_path: str, is_mock: bool, device_id_file: str) -> None:
    # Self-assign (and persist) this device's id; the cloud never hands one down.
    device_id = load_or_create_device_id(device_id_file)

    # Load and correct the configuration (broker bootstrap only)
    list_of_configurables: list[type[AbstractConfigurable]] = [MQTTManager]
    configuration = GlobalConfiguration(config_path)
    configuration.correct_configuration(list_of_configurables)
    configuration.save()

    # Register sensors + MQTT tasks
    tasks: list[AbstractMQTTTask] = [SensorManager(build_sensors(is_mock))]

    # Load and connect the MQTT manager
    manager = MQTTManager(
        config=configuration.for_configurable(MQTTManager),
        tasks=tasks,
        device_id=device_id,
        target=TARGET,
    )
    manager.connect()

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        manager.disconnect()


if __name__ == "__main__":
    args = parse_args()
    if args.selftest:
        run_selftest()
    else:
        run(config_path=args.config, is_mock=args.mock, device_id_file=args.device_id_file)
