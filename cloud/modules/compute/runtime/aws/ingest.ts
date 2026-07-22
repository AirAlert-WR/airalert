import { IoTDataPlaneClient, PublishCommand } from "@aws-sdk/client-iot-data-plane";
import {
    controllerIdFromTopic,
    DEVICE_STATUS,
    REGISTRATION_TOPIC,
    TASK_NAME_SENSOR,
    taskTopic,
    TOPIC_SEGMENT_SENSOR,
    TOPIC_SEGMENT_STATUS,
} from "@airalert/shared";
import { handleAnnounce, handleMeasurement, setDeviceOnline } from "@airalert/core";

import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";

/**
 * AWS ingest Lambda (registration model). Invoked by IoT rules that forward
 *   SELECT topic() as topic, * as payload FROM 'registration'
 *   SELECT topic() as topic, * as payload FROM '+/sensor'
 * (device online/offline is best driven by IoT lifecycle presence events).
 *
 * Dispatches to the shared handlers, then — after the slot interval — re-triggers
 * a measurement on `<id>/task`. The Lambda timeout must exceed the interval. The
 * datastore is PostgreSQL (Amazon RDS) via the same adapter; the schema is
 * ensured once per cold start.
 */
const datastore = new PostgresDatastore();
await datastore.init();
// The Lambda runtime injects AWS_REGION; fall back for local invocation.
const iotData = new IoTDataPlaneClient({ region: globalThis.process?.env?.AWS_REGION ?? "eu-central-1" });

interface IotEvent {
    topic: string;
    payload: unknown;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function handler(event: IotEvent): Promise<void> {
    const { topic, payload } = event;

    if (topic === REGISTRATION_TOPIC) {
        await handleAnnounce(datastore, payload);
        return;
    }
    const deviceId = controllerIdFromTopic(topic);
    if (!deviceId) return;

    if (topic.endsWith(`/${TOPIC_SEGMENT_STATUS}`)) {
        const online = payload === DEVICE_STATUS.ONLINE ||
            (payload as { status?: string })?.status === DEVICE_STATUS.ONLINE;
        await setDeviceOnline(datastore, deviceId, online);
        return;
    }
    if (topic.endsWith(`/${TOPIC_SEGMENT_SENSOR}`)) {
        const result = await handleMeasurement(datastore, deviceId, payload);
        if (result.stored && result.retriggerAfterSec !== undefined) {
            await sleep(result.retriggerAfterSec * 1000);
            await iotData.send(new PublishCommand({
                topic: taskTopic(deviceId),
                qos: 0,
                payload: Buffer.from(JSON.stringify({ name: TASK_NAME_SENSOR })),
            }));
        }
    }
}
