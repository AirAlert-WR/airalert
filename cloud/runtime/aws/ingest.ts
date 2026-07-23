/**
 * ingest entrypoint (aws) — runtime composition root; one Lambda, two triggers:
 *
 *  - **IoT rules** forward `registration` / `+/sensor` / `+/status`; each event
 *    goes to compute's shared `dispatch`, which stores the measurement and reports
 *    whether a re-trigger is due. If so, the broker's SQS delay queue is asked to
 *    deliver a retrigger after the interval — no Lambda sleep.
 *  - **SQS** delivers that delayed message back here; the broker then publishes
 *    the actual `<id>/task` over IoT Core.
 *
 * The datastore is PostgreSQL (Amazon RDS) via the same adapter; the schema is
 * ensured once per cold start.
 */
import { dispatch } from "@airalert/modules/compute/runtime/ingest.ts";
import { PostgresDatastore } from "@airalert/modules/datastore/runtime/postgres.ts";
import { publishTask, scheduleRetrigger } from "@airalert/modules/broker/runtime/aws/retrigger.ts";

const datastore = new PostgresDatastore();
await datastore.init();

interface IotEvent {
    topic: string;
    payload: unknown;
}
interface SqsEvent {
    Records: { body: string }[];
}

function isSqsEvent(event: unknown): event is SqsEvent {
    return typeof event === "object" && event !== null && Array.isArray((event as SqsEvent).Records);
}

export async function handler(event: IotEvent | SqsEvent): Promise<void> {
    // SQS-delayed retrigger: fire the actual task now.
    if (isSqsEvent(event)) {
        for (const record of event.Records) {
            const { deviceId } = JSON.parse(record.body) as { deviceId: string };
            await publishTask(deviceId);
        }
        return;
    }

    // IoT-rule message: store it, then enqueue the next retrigger (delayed by SQS).
    const { deviceId, retriggerAfterSec } = await dispatch(datastore, event.topic, event.payload);
    if (deviceId && retriggerAfterSec !== undefined) {
        await scheduleRetrigger(deviceId, retriggerAfterSec);
    }
}
