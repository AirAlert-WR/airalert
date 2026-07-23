/**
 * ingest entrypoint (docker) — the collection's runtime composition root for the
 * ingest worker. It owns the MQTT transport around compute's neutral `dispatch`
 * and composes the cross-module runtime pieces (the datastore adapter, the
 * broker's service/registration config, credential hashing, and the docker
 * retrigger timer). Modules stay import-clean; this root does the wiring.
 *
 * Subscribes to announcements (`registration`), status (`+/status`) and
 * measurements (`+/sensor`), hands each message to `dispatch`, and re-triggers
 * `<id>/task` after the slot interval with a cheap in-process timer.
 */
import mqtt from "mqtt";
import { REGISTRATION_TOPIC, SENSOR_TOPIC_FILTER, TOPIC_SEGMENT_STATUS } from "@airalert/shared";

import { dispatch } from "@airalert/modules/compute/runtime/ingest.ts";
import { mqttServiceConfig, registrationConfig } from "@airalert/modules/broker/runtime/config.ts";
import { generateSalt, hashPassword } from "@airalert/modules/broker/runtime/credentials.ts";
import { scheduleRetrigger } from "@airalert/modules/broker/runtime/docker/retrigger.ts";
import { PostgresDatastore } from "@airalert/modules/datastore/runtime/postgres.ts";
import type { MqttCredential } from "@airalert/modules/datastore/runtime/credential_store.ts";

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
