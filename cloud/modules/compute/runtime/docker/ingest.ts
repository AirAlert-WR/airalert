/**
 * ingest entrypoint (docker) — the MQTT transport around the shared `dispatch`.
 * Subscribes to announcements (`registration`), status (`+/status`) and
 * measurements (`+/sensor`), hands each message to `dispatch`, and re-triggers
 * `<id>/task` after the slot interval with a cheap in-process timer (the worker
 * is long-running, so there is nothing to pay for while it waits).
 */
import mqtt from "mqtt";
import { REGISTRATION_TOPIC, SENSOR_TOPIC_FILTER, TOPIC_SEGMENT_STATUS } from "@airalert/shared";

import { mqttServiceConfig, registrationConfig } from "../../../broker/runtime/config.ts";
import { generateSalt, hashPassword } from "../../../broker/runtime/credentials.ts";
import { scheduleRetrigger } from "../../../broker/runtime/docker/retrigger.ts";
import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";
import type { MqttCredential } from "@airalert/modules/datastore/runtime/credential_store.ts";
import { dispatch } from "../ingest.ts";

const datastore = new PostgresDatastore();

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

async function main() {
    await datastore.init();
    await seedCredentials();

    const client = await connect();
    console.log("AirAlert ingest (docker) connected; subscribing to registration + status + sensor");
    await client.subscribeAsync([SENSOR_TOPIC_FILTER, `+/${TOPIC_SEGMENT_STATUS}`, REGISTRATION_TOPIC]);

    client.on("message", async (topic, payload) => {
        try {
            const { deviceId, retriggerAfterSec } = await dispatch(datastore, topic, payload.toString("utf-8"));
            if (deviceId && retriggerAfterSec !== undefined) {
                scheduleRetrigger(client, deviceId, retriggerAfterSec);
            }
        } catch (e) {
            console.error("Ingest message error:", e);
        }
    });
}

await main();
