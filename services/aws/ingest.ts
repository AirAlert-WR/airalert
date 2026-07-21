import { IoTDataPlaneClient, PublishCommand } from "@aws-sdk/client-iot-data-plane";
import { controllerIdFromTopic, TASK_NAME_SENSOR, taskTopic } from "@airalert/shared";
import { handleMeasurement } from "@airalert/core";

import { awsConfig } from "./config.ts";
import { DynamoDatastore } from "./adapters/dynamo.ts";

/**
 * AWS ingest Lambda, invoked by the IoT rule
 *   SELECT topic() as id, * as data FROM '+/sensor'
 *
 * It delegates to the shared `handleMeasurement` handler, then (like the former
 * HandleMeasurementLambda) waits the controller's interval and re-triggers a
 * measurement on `<id>/task`. The Lambda timeout must exceed the interval.
 */

const datastore = new DynamoDatastore();
const iotData = new IoTDataPlaneClient({ region: awsConfig.region });

interface IotRuleEvent {
    id: string; // topic, e.g. "controller-123/sensor"
    data: Record<string, unknown>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function handler(event: IotRuleEvent): Promise<void> {
    const controllerId = controllerIdFromTopic(event.id);
    if (!controllerId) return;

    const result = await handleMeasurement(datastore, controllerId, event.data);
    if (!result.stored || result.retriggerAfterSec === undefined) return;

    await sleep(result.retriggerAfterSec * 1000);
    await iotData.send(
        new PublishCommand({
            topic: taskTopic(controllerId),
            qos: 0,
            payload: Buffer.from(JSON.stringify({ name: TASK_NAME_SENSOR })),
        }),
    );
}
