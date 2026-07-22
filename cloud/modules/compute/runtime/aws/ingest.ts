/**
 * ingest entrypoint (aws) — the IoT-rule Lambda around the shared `dispatch`.
 * IoT rules forward `registration` and `+/sensor` (and `+/status`) here; each
 * event goes straight to `dispatch`, which stores the measurement and reports
 * whether a re-trigger is due. The datastore is PostgreSQL (Amazon RDS) via the
 * same adapter; the schema is ensured once per cold start.
 *
 * NOTE — the re-trigger is intentionally NOT implemented with a `sleep`: a Lambda
 * billed for the whole idle interval is expensive. It needs a **server-side
 * timer** (see the TODO below), which is also where this touches the broker (it
 * ends in an IoT Core publish to `<id>/task`). Until that is wired, aws stores
 * measurements but does not prompt the next one.
 */
import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";
import { dispatch } from "../ingest.ts";

const datastore = new PostgresDatastore();
await datastore.init();

interface IotEvent {
    topic: string;
    payload: unknown;
}

export async function handler(event: IotEvent): Promise<void> {
    const { deviceId, retriggerAfterSec } = await dispatch(datastore, event.topic, event.payload);

    if (deviceId && retriggerAfterSec !== undefined) {
        // TODO(retrigger): schedule the next measurement with a SERVER-SIDE timer,
        // never a Lambda sleep. Plan: a one-shot, self-deleting EventBridge
        // Scheduler entry firing at now+retriggerAfterSec whose universal target
        // publishes { name: TASK_NAME_SENSOR } to `taskTopic(deviceId)` on IoT
        // Core (the broker touchpoint). The compute/aws deploy adds the scheduler
        // role; this handler creates the schedule. Not wired yet — see stack notes.
    }
}
