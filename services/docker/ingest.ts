import mqtt from "mqtt";
import {
    controllerIdFromTopic,
    SENSOR_TOPIC_FILTER,
    TASK_NAME_SENSOR,
    taskTopic,
} from "@airalert/shared";
import { handleMeasurement } from "@airalert/core";

import { mqttConfig } from "./config.ts";
import { generateSalt, hashPassword } from "./credentials.ts";
import { PostgresDatastore } from "./adapters/postgres.ts";

/**
 * MQTT ingest worker (docker adapter). Subscribes to `+/sensor`, delegates each
 * measurement to the shared `handleMeasurement` handler, and re-triggers a
 * measurement on `<id>/task` after the returned interval. Transport concerns
 * (subscribe, timers, publish) live here; the decision logic lives in core.
 */

const datastore = new PostgresDatastore();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Seed the internal MQTT service account so the broker can authenticate us. */
async function ensureServiceAccount(): Promise<void> {
    const salt = generateSalt();
    const passwordHash = await hashPassword(salt, mqttConfig.password);
    await datastore.upsertCredential({
        username: mqttConfig.username,
        salt,
        passwordHash,
        kind: "service",
    });
}

function connect(): Promise<mqtt.MqttClient> {
    const client = mqtt.connect(mqttConfig.url, {
        clientId: "airalert-ingest",
        username: mqttConfig.username,
        password: mqttConfig.password,
        reconnectPeriod: 2000,
        clean: true,
    });
    return new Promise((resolve, reject) => {
        client.once("connect", () => resolve(client));
        client.once("error", reject);
    });
}

async function main() {
    await datastore.init();
    await ensureServiceAccount();

    const client = await connect();
    console.log(`AirAlert ingest (docker) connected; subscribing to '${SENSOR_TOPIC_FILTER}'`);
    await client.subscribeAsync(SENSOR_TOPIC_FILTER);

    client.on("message", async (topic, payload) => {
        try {
            const controllerId = controllerIdFromTopic(topic);
            if (!controllerId) return;

            const result = await handleMeasurement(
                datastore,
                controllerId,
                JSON.parse(payload.toString("utf-8")),
            );
            if (!result.stored || result.retriggerAfterSec === undefined) return;

            const existing = timers.get(controllerId);
            if (existing !== undefined) clearTimeout(existing);
            const handle = setTimeout(() => {
                timers.delete(controllerId);
                client.publish(
                    taskTopic(controllerId),
                    JSON.stringify({ name: TASK_NAME_SENSOR }),
                    { qos: 0 },
                );
            }, result.retriggerAfterSec * 1000);
            timers.set(controllerId, handle);
        } catch (e) {
            console.error("Ingest message error:", e);
        }
    });
}

await main();
