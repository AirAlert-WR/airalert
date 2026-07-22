import mqtt from "mqtt";
import {
    controllerIdFromTopic,
    DEVICE_STATUS,
    REGISTRATION_TOPIC,
    SENSOR_TOPIC_FILTER,
    TASK_NAME_SENSOR,
    taskTopic,
    TOPIC_SEGMENT_SENSOR,
    TOPIC_SEGMENT_STATUS,
} from "@airalert/shared";
import { handleAnnounce, handleMeasurement, setDeviceOnline } from "@airalert/core";

import { mqttServiceConfig, registrationConfig } from "../../../broker/runtime/config.ts";
import { generateSalt, hashPassword } from "../../../broker/runtime/credentials.ts";
import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";
import type { MqttCredential } from "../../../datastore/runtime/credential_store.ts";

/**
 * MQTT ingest worker (docker adapter). Subscribes to device announcements
 * (`registration`), status (`+/status`) and measurements (`+/sensor`), delegates
 * to the shared handlers, and re-triggers `<id>/task` after the interval of the
 * slot the device fills. Transport lives here; decisions live in core.
 */

const datastore = new PostgresDatastore();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Seed the shared service + registration credentials the broker authenticates. */
async function seedCredentials(): Promise<void> {
    const accounts: Array<Pick<MqttCredential, "username" | "kind"> & { password: string }> = [
        { username: mqttServiceConfig.username, password: mqttServiceConfig.password, kind: "service" },
        { username: registrationConfig.username, password: registrationConfig.password, kind: "registration" },
    ];
    for (const a of accounts) {
        const salt = generateSalt();
        const passwordHash = await hashPassword(salt, a.password);
        await datastore.upsertCredential({ username: a.username, salt, passwordHash, kind: a.kind });
    }
}

function connect(): Promise<mqtt.MqttClient> {
    const client = mqtt.connect(mqttServiceConfig.url, {
        clientId: "airalert-ingest",
        username: mqttServiceConfig.username,
        password: mqttServiceConfig.password,
        reconnectPeriod: 2000,
        clean: true,
    });
    return new Promise((resolve, reject) => {
        client.once("connect", () => resolve(client));
        client.once("error", reject);
    });
}

function scheduleRetrigger(client: mqtt.MqttClient, deviceId: string, afterSec: number): void {
    const existing = timers.get(deviceId);
    if (existing !== undefined) clearTimeout(existing);
    const handle = setTimeout(() => {
        timers.delete(deviceId);
        client.publish(taskTopic(deviceId), JSON.stringify({ name: TASK_NAME_SENSOR }), { qos: 0 });
    }, afterSec * 1000);
    timers.set(deviceId, handle);
}

async function main() {
    await datastore.init();
    await seedCredentials();

    const client = await connect();
    console.log("AirAlert ingest (docker) connected; subscribing to registration + status + sensor");
    await client.subscribeAsync([SENSOR_TOPIC_FILTER, `+/${TOPIC_SEGMENT_STATUS}`, REGISTRATION_TOPIC]);

    client.on("message", async (topic, payload) => {
        try {
            if (topic === REGISTRATION_TOPIC) {
                await handleAnnounce(datastore, JSON.parse(payload.toString("utf-8")));
                return;
            }
            const deviceId = controllerIdFromTopic(topic);
            if (!deviceId) return;

            if (topic.endsWith(`/${TOPIC_SEGMENT_STATUS}`)) {
                await setDeviceOnline(datastore, deviceId, payload.toString("utf-8") === DEVICE_STATUS.ONLINE);
                return;
            }
            if (topic.endsWith(`/${TOPIC_SEGMENT_SENSOR}`)) {
                const result = await handleMeasurement(datastore, deviceId, JSON.parse(payload.toString("utf-8")));
                if (result.stored && result.retriggerAfterSec !== undefined) {
                    scheduleRetrigger(client, deviceId, result.retriggerAfterSec);
                }
            }
        } catch (e) {
            console.error("Ingest message error:", e);
        }
    });
}

await main();
