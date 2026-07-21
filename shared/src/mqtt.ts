import { z } from "zod";
import { DataAirQualitySchema } from "./data.ts";

/**
 * Provider-neutral MQTT contract shared by the cloud and the controller.
 *
 * The controller communicates over two per-device topics:
 *
 *   - uplink   `<id>/sensor`  controller -> cloud   payload: {@link SensorMeasurementSchema}
 *   - downlink `<id>/task`    cloud -> controller   payload: {@link TaskCommandSchema}
 *
 * The cloud ingest worker subscribes to the wildcard {@link SENSOR_TOPIC_FILTER}
 * (`+/sensor`) to receive measurements from every controller, exactly like the
 * former AWS IoT rule `SELECT topic() as id, * as data FROM '+/sensor'`.
 */

/** Topic segment a controller publishes fresh measurements on. */
export const TOPIC_SEGMENT_SENSOR = "sensor";
/** Topic segment the cloud sends task commands on. */
export const TOPIC_SEGMENT_TASK = "task";
/** Topic segment carrying a device's retained online/offline status (LWT). */
export const TOPIC_SEGMENT_STATUS = "status";

/** Shared topic every device announces itself on; the cloud subscribes to it. */
export const REGISTRATION_TOPIC = "registration";

/** Retained per-device status values (offline is set via the MQTT last will). */
export const DEVICE_STATUS = { ONLINE: "online", OFFLINE: "offline" } as const;
export type DeviceStatus = typeof DEVICE_STATUS[keyof typeof DEVICE_STATUS];

/** Task name that instructs a controller to perform a measurement cycle. */
export const TASK_NAME_SENSOR = "sensor";

/** Build the uplink topic a specific controller publishes measurements on. */
export function sensorTopic(controllerId: string): string {
    return `${controllerId}/${TOPIC_SEGMENT_SENSOR}`;
}

/** Build the downlink topic the cloud sends task commands to a controller on. */
export function taskTopic(controllerId: string): string {
    return `${controllerId}/${TOPIC_SEGMENT_TASK}`;
}

/** Build the retained status topic for a device (online/offline). */
export function statusTopic(deviceId: string): string {
    return `${deviceId}/${TOPIC_SEGMENT_STATUS}`;
}

/** Wildcard filter the cloud ingest worker subscribes to for all controllers. */
export const SENSOR_TOPIC_FILTER = `+/${TOPIC_SEGMENT_SENSOR}`;

/** Extract the controller id from a `<id>/<segment>` topic (null if malformed). */
export function controllerIdFromTopic(topic: string): string | null {
    const id = topic.split("/")[0];
    return id && id.length > 0 ? id : null;
}

/* -------------------------------------------------------------------------- */
/*  Payload envelopes                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Payload published by a controller on `<id>/sensor`.
 *
 * It is the flattened air quality data (the same keys the sensors emit).
 */
export const SensorMeasurementSchema = DataAirQualitySchema;
/** Type of a measurement payload published by a controller. */
export type SensorMeasurement = z.infer<typeof SensorMeasurementSchema>;

/**
 * Command envelope the cloud publishes on `<id>/task`.
 *
 * The controller dispatches by `name` (the target task's topic segment, e.g.
 * {@link TASK_NAME_SENSOR}) and passes `data` to that task.
 *
 * @member name the task to trigger on the controller
 * @member data optional payload handed to the task
 */
export const TaskCommandSchema = z.object({
    name: z.string().min(1),
    data: z.record(z.unknown()).optional(),
});
/** Type of a task command sent from the cloud to a controller. */
export type TaskCommand = z.infer<typeof TaskCommandSchema>;

/**
 * Desired controller state (provider-neutral replacement for the AWS IoT
 * device shadow). The ingest worker reads `settings.interval` to decide how
 * long to wait before re-triggering a measurement.
 *
 * @member settings the desired mutable settings for the controller
 */
export const DesiredControllerStateSchema = z.object({
    settings: z.object({
        interval: z.number().int().positive().min(10),
    }),
});
/** Type of the desired controller state. */
export type DesiredControllerState = z.infer<typeof DesiredControllerStateSchema>;
