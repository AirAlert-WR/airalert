import logging
from enum import StrEnum
import json
import ssl

import paho.mqtt.client as mqtt
from pydantic import ValidationError

from src.mqttTasks.base import AbstractMQTTTask
from src.utils.configuration import AbstractConfigurable
from src.generated.models import DeviceAnnounce, TaskCommand


# Provider-neutral MQTT contract (mirrors shared/src/mqtt.ts). The controller
# self-registers on a shared topic and reports online/offline via a retained
# per-device status topic (offline is delivered by the broker as the last will).
REGISTRATION_TOPIC = "registration"
STATUS_SEGMENT = "status"
DEVICE_ONLINE = "online"
DEVICE_OFFLINE = "offline"


class MQTTManager(AbstractConfigurable):
    """
    Class for providing mqtt functionality
    """

    class _MQTTConfigKeys(StrEnum):
        """
        Enum with keys for reading the configuration
        """
        USER_NAME       = "username"
        USER_PASSWORD   = "password"

        CERT_ROOTCA     = "path_RootCA"
        CERT_DEVCERT    = "path_Certificate"
        CERT_PRIVKEY    = "path_PrivateKey"

        USE_TLS         = "use_tls"

        SERVER_HOST     = "host"
        SERVER_PORT     = "port"


    def __init__(
        self,
        config: dict[str,any],
        tasks: list[AbstractMQTTTask],
        device_id: str,
        target: str | None = None,
    ) -> None:
        """
        Custom constructor for the class

        :param config: the global configuration (broker bootstrap only)
        :param tasks: tasks to add for messaging (topics and actions)
        :param device_id: this device's self-assigned id (MQTT client id +
                          per-device topic prefix; not read from config)
        :param target: controller target reported in the registration announce
        """
        # Call the super constructor
        super().__init__(config)

        keys = self._MQTTConfigKeys

        # The device self-assigns its id (registration model); the broker
        # bootstrap config never carries one.
        self._client_id = device_id
        self._target = target
        self._status_topic = f"{self._client_id}/{STATUS_SEGMENT}"
        self._task_dictionary = {task.topic: task for task in tasks}
        self._connect_host = self._config[keys.SERVER_HOST]
        self._connect_port = self._config[keys.SERVER_PORT]

        # creating and configuring the mqtt client
        self._client = mqtt.Client(
            client_id   = self._client_id,
        )

        # Last will: if the connection drops, the broker publishes our retained
        # status as offline so the cloud can mark this device offline.
        self._client.will_set(
            topic   = self._status_topic,
            payload = DEVICE_OFFLINE,
            qos     = 1,
            retain  = True,
        )

        # Setting tls connection
        if self._config[keys.USE_TLS]:    # Optionally deactivate tls if not necessary
            self._client.tls_set(
                ca_certs    = self._config[keys.CERT_ROOTCA],
                certfile    = self._config[keys.CERT_DEVCERT],
                keyfile     = self._config[keys.CERT_PRIVKEY],
                cert_reqs   = ssl.CERT_REQUIRED,
                tls_version = ssl.PROTOCOL_TLSv1_2,
                ciphers     = None
            )
            self._client.tls_insecure_set(False)

        # Setting username and password
        self._client.username_pw_set(
            username    = self._config[keys.USER_NAME],
            password    = self._config[keys.USER_PASSWORD],
        )

        # Setting constant for one main subscribed task
        self.TOPIC_TASK = f"{self._client_id}/task"

        # Setting internal methods for mqtt client
        self._set_methods_for_internal_client()


    def _set_methods_for_internal_client(self) -> None:
        """
        INTERNAL: setter for event methods, specialized on the internal client
        """

        def event_on_connect(client: mqtt.Client, userdata, flags, rc: int):
            """
            called on connecting
            """
            if rc == 0:
                # print success
                logging.info("HINT (MQTTManager): Connection established")

                # Subscribe to the task topic
                client.subscribe(
                    topic   = self.TOPIC_TASK
                )

                # Announce ourselves so the cloud lists us as an available
                # device (self-registration model), and mark our retained
                # status online (the last will covers the offline case).
                self._announce(client)
                client.publish(
                    topic   = self._status_topic,
                    payload = DEVICE_ONLINE,
                    qos     = 1,
                    retain  = True,
                )

                # Setting this Manager instance for all tasks
                for topic_name in self._task_dictionary.keys():
                    self._task_dictionary[topic_name].manager = self
                    # Initial task:
                    logging.info("HINT (MQTTManager): Executing initial commands")
                    self._task_dictionary[topic_name].process_mqtt_task({})




            else:
                # else print error
                logging.error(f"ERROR (MQTTManager): Connection not successful, Code {rc}")

        def event_on_disconnect(client: mqtt.Client, userdata, rc: int):
            """
            called on disconnecting
            """
            # Stopping the internal thread
            client.loop_stop()
            # Logging
            if rc == 0:
                logging.info("HINT (MQTTManager): Client disconnected")
            else:
                logging.error(f"ERROR (MQTTManager): Disconnection failure, Code {rc}")

        def event_on_message(client: mqtt.Client, userdata, message: mqtt.MQTTMessage):
            """
            called on receiving a message for a subscribed topic
            """
            try:
                # Fetching topic and raw payload from message
                topic = message.topic
                payload_raw = message.payload.decode("utf-8")
                # Logging
                logging.info(f"HINT (MQTTManager): Message received for topic {topic}: {payload_raw}")

                # Convert json to dictionary
                data_dict: dict = json.loads(payload_raw)

                # Validate against the shared TaskCommand contract (kept in sync
                # with the cloud via the generated models).
                command = TaskCommand.model_validate(data_dict)
                task_name = command.name
                task_data = command.data or {}

                # Execute task associated to topic
                self._task_dictionary[task_name].process_mqtt_task(task_data)
            except json.JSONDecodeError:
                # Log on exception
                logging.error(f"ERROR (MQTTManager): Failed to decode json.")
            except ValidationError as e:
                # Log on invalid task command
                logging.error(f"ERROR (MQTTManager): Invalid task command \n{e}")
            except Exception as e:
                # Log on exception
                logging.error(f"ERROR (MQTTManager): Message gathering problem \n{e}")


        # setting internal event listeners
        self._client.on_connect     = event_on_connect
        self._client.on_disconnect  = event_on_disconnect
        self._client.on_message     = event_on_message


    def _announce(self, client: mqtt.Client) -> None:
        """
        INTERNAL: publish a registration announce on the shared topic.

        The payload is the shared ``DeviceAnnounce`` contract, so the cloud can
        validate it and add this device to the "available" list.
        """
        announce = DeviceAnnounce(deviceId=self._client_id, target=self._target)
        client.publish(
            topic   = REGISTRATION_TOPIC,
            payload = announce.model_dump_json(exclude_none=True),
            qos     = 1,
        )
        logging.info(f"HINT (MQTTManager): Announced device {self._client_id}")


    def connect(self) -> None:
        """
        Method for attempting a server connection.
        """

        #TEMP TODO
        self._client.on_log = lambda c, u, l, s: print("LOG paho:", s)

        # Performing the connection
        self._client.connect(
            host    = self._connect_host,
            port    = self._connect_port
        )
        # Starting the internal thread
        self._client.loop_start()


    def disconnect(self) -> None:
        """
        Method for disconnecting from the client
        """
        # Graceful shutdown: mark ourselves offline before a clean disconnect
        # (a clean disconnect does not trigger the last will).
        self._client.publish(
            topic   = self._status_topic,
            payload = DEVICE_OFFLINE,
            qos     = 1,
            retain  = True,
        )
        self._client.disconnect()


    def submit(self, topic: str, data: dict) -> None:
        """
        Method for sending a message to the connected mqtt server

        :param topic: topic identifier to submit on
        :param data: data dictionary to submit
        """
        # Checking for topic validity
        if topic not in self._task_dictionary.keys():
            logging.error(f"ERROR (MQTTManager): Topic {topic} not registered")
            return

        # Converting data to json
        data_json = json.dumps(data)

        # Creating the full (unique) topic identifier
        full_topic = f"{self._client_id}/{topic}"

        # Publishing the content
        self._client.publish(
            topic   = full_topic,
            payload = data_json
        )
        # Logging
        logging.info(f"HINT (MQTTManager): Message sent on {topic}")

    '''
    Methods to override
    '''
    @classmethod
    def section(cls) -> str:
        return "mqtt"

    @staticmethod
    def _as_bool(value: any, default: bool = False) -> bool:
        # Accept native TOML booleans as well as legacy string values.
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in ("1", "true", "yes", "on")
        return default

    @staticmethod
    def _as_int(value: any, default: int) -> int:
        # Accept native TOML integers as well as numeric strings.
        if isinstance(value, bool):
            return default
        if isinstance(value, int):
            return value
        if isinstance(value, str) and value.isdigit():
            return int(value)
        return default

    @classmethod
    def mod_config(cls, loaded_config: dict[str,any]) -> dict[str,any]:

        keys = cls._MQTTConfigKeys
        return {
            keys.USER_NAME      : loaded_config.get(keys.USER_NAME,     ""),
            keys.USER_PASSWORD  : loaded_config.get(keys.USER_PASSWORD, ""),
            keys.CERT_ROOTCA    : loaded_config.get(keys.CERT_ROOTCA,   "certs/rootCA.pem"),
            keys.CERT_DEVCERT   : loaded_config.get(keys.CERT_DEVCERT,  "certs/certificate.pem.crt"),
            keys.CERT_PRIVKEY   : loaded_config.get(keys.CERT_PRIVKEY,  "certs/private.pem.key"),
            keys.USE_TLS        : cls._as_bool(loaded_config.get(keys.USE_TLS, False)),
            keys.SERVER_HOST    : loaded_config.get(keys.SERVER_HOST,   "127.0.0.1"),
            keys.SERVER_PORT    : cls._as_int(loaded_config.get(keys.SERVER_PORT, 3181), 3181),
        }
