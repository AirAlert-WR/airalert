import { DataAirQualitySchema } from "@airalert/shared";
import type { Datastore } from "../ports.ts";

/** Measurements may arrive partially populated; store whatever keys are valid. */
const LenientMeasurementSchema = DataAirQualitySchema.partial();

export interface IngestResult {
    /** Whether the measurement was accepted and stored. */
    stored: boolean;
    /** If set, re-trigger a measurement on the device after this many seconds. */
    retriggerAfterSec?: number;
}

/**
 * Handle one measurement from `<deviceId>/sensor`: accept it from a known
 * device, store it, and re-trigger only if the device is assigned to a slot
 * (unassigned devices are stored but never driven). The transport (subscribe,
 * timer, publish) lives in the platform adapter.
 */
export async function handleMeasurement(
    datastore: Datastore,
    deviceId: string,
    rawPayload: unknown,
): Promise<IngestResult> {
    if (!(await datastore.getDevice(deviceId))) {
        return { stored: false }; // unknown device — ignore
    }

    const parsed = LenientMeasurementSchema.safeParse(rawPayload);
    if (!parsed.success) {
        return { stored: false };
    }
    await datastore.insertMeasurement(deviceId, parsed.data);

    const slot = await datastore.slotForDevice(deviceId);
    return slot ? { stored: true, retriggerAfterSec: slot.interval } : { stored: true };
}
