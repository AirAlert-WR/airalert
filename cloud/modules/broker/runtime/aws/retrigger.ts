/**
 * broker retrigger (aws) — an SQS delay queue instead of a Lambda sleep.
 *
 * `schedule` enqueues a message with `DelaySeconds`, and SQS delivers it after the
 * interval (capped at its 900s max — fine, retriggers are seconds-to-minutes).
 * When that delayed message reaches the ingest Lambda, `publish` sends the actual
 * `<id>/task` over IoT Core. Nothing is billed while the delay elapses.
 */
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { IoTDataPlaneClient, PublishCommand } from "@aws-sdk/client-iot-data-plane";
import { TASK_NAME_SENSOR, taskTopic } from "@airalert/shared";
import { retriggerConfig } from "../config.ts";

const SQS_MAX_DELAY = 900;

const sqs = new SQSClient({});
const iot = new IoTDataPlaneClient({ region: globalThis.process?.env?.AWS_REGION });

/** Enqueue the device's next measurement to fire after `afterSec` (SQS delivers it). */
export async function scheduleRetrigger(deviceId: string, afterSec: number): Promise<void> {
    await sqs.send(new SendMessageCommand({
        QueueUrl: retriggerConfig.queueUrl,
        DelaySeconds: Math.min(Math.max(Math.round(afterSec), 0), SQS_MAX_DELAY),
        MessageBody: JSON.stringify({ deviceId }),
    }));
}

/** Publish the "take a measurement" task to a device (when the delayed message fires). */
export async function publishTask(deviceId: string): Promise<void> {
    await iot.send(new PublishCommand({
        topic: taskTopic(deviceId),
        qos: 0,
        payload: new TextEncoder().encode(JSON.stringify({ name: TASK_NAME_SENSOR })),
    }));
}
