/**
 * The ingest **dispatch** — defined once, shared by both platforms. Given a
 * broker message (topic + payload) it routes to the right @airalert/core handler
 * and reports whether the device should be re-triggered. Pure logic: no MQTT
 * client, no IoT SDK, no transport. Each platform's entrypoint owns the
 * transport (subscribe / event) and the re-trigger mechanism.
 */
import {
    controllerIdFromTopic,
    DEVICE_STATUS,
    REGISTRATION_TOPIC,
    TOPIC_SEGMENT_SENSOR,
    TOPIC_SEGMENT_STATUS,
} from "@airalert/shared";
import { handleAnnounce, handleMeasurement, setDeviceOnline } from "@airalert/core";
import type { Datastore } from "@airalert/modules/datastore/module.ts";

export interface DispatchResult {
    /** The device the message concerned (if any). */
    deviceId?: string;
    /**
     * Set when a measurement was stored: re-trigger this device's next
     * measurement after this many seconds. How to schedule that is the
     * platform's job (docker: a timer + MQTT publish; aws: a server-side timer).
     */
    retriggerAfterSec?: number;
}

/** Decode a payload that may arrive as a JSON string (docker) or already parsed (aws). */
function decode(payload: unknown): unknown {
    return typeof payload === "string" ? JSON.parse(payload) : payload;
}

/** Route one broker message to a core handler. Returns any follow-up the caller must do. */
export async function dispatch(
    datastore: Datastore,
    topic: string,
    payload: unknown,
): Promise<DispatchResult> {
    if (topic === REGISTRATION_TOPIC) {
        await handleAnnounce(datastore, decode(payload));
        return {};
    }
    const deviceId = controllerIdFromTopic(topic);
    if (!deviceId) return {};

    if (topic.endsWith(`/${TOPIC_SEGMENT_STATUS}`)) {
        const status = typeof payload === "string" ? payload : (payload as { status?: string })?.status;
        await setDeviceOnline(datastore, deviceId, status === DEVICE_STATUS.ONLINE);
        return { deviceId };
    }
    if (topic.endsWith(`/${TOPIC_SEGMENT_SENSOR}`)) {
        const result = await handleMeasurement(datastore, deviceId, decode(payload));
        if (result.stored && result.retriggerAfterSec !== undefined) {
            return { deviceId, retriggerAfterSec: result.retriggerAfterSec };
        }
        return { deviceId };
    }
    return {};
}
