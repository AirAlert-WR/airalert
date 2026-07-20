import mqtt, { type MqttClient } from "mqtt";
import { mqttConfig } from "./config.ts";

/**
 * Connect to the MQTT broker (EMQX) with the service credentials and resolve
 * once the connection is established.
 */
export function connectMqtt(clientId: string): Promise<MqttClient> {
    const client = mqtt.connect(mqttConfig.url, {
        clientId,
        username: mqttConfig.username,
        password: mqttConfig.password,
        reconnectPeriod: 2000,
        clean: true,
    });
    return new Promise((resolve, reject) => {
        client.once("connect", () => resolve(client));
        client.once("error", (err) => reject(err));
    });
}
