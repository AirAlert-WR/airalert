/**
 * broker retrigger (docker) — schedule a "take a measurement" task to a device.
 *
 * The worker is long-running, so this is a cheap in-process timer: after the slot
 * interval it publishes `{ name: sensor }` to `<id>/task` over MQTT. The MQTT
 * client is injected by the caller (the ingest worker already holds one), so the
 * broker owns the *scheduling* without opening a second connection.
 */
import type mqtt from "mqtt";
import { TASK_NAME_SENSOR, taskTopic } from "@airalert/shared";

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Schedule the device's next measurement after `afterSec` (replaces any pending one). */
export function scheduleRetrigger(client: mqtt.MqttClient, deviceId: string, afterSec: number): void {
    const existing = timers.get(deviceId);
    if (existing !== undefined) clearTimeout(existing);
    const handle = setTimeout(() => {
        timers.delete(deviceId);
        client.publish(taskTopic(deviceId), JSON.stringify({ name: TASK_NAME_SENSOR }), { qos: 0 });
    }, afterSec * 1000);
    timers.set(deviceId, handle);
}
