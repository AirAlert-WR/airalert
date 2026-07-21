import { DataAirQualitySchema } from "@airalert/shared";
import type { Datastore } from "../ports.ts";

/** Measurements may arrive partially populated; store whatever keys are valid. */
const LenientMeasurementSchema = DataAirQualitySchema.partial();

export interface IngestResult {
    /** Whether the measurement was accepted and stored. */
    stored: boolean;
    /** If set, re-trigger a measurement on the controller after this many seconds. */
    retriggerAfterSec?: number;
}

/**
 * Handle one measurement from `<id>/sensor`: authorize, validate, store, and
 * report when to re-trigger. The transport (subscribe, timer, publish) lives in
 * the platform adapter; this is the pure decision logic.
 */
export async function handleMeasurement(
    datastore: Datastore,
    controllerId: string,
    rawPayload: unknown,
): Promise<IngestResult> {
    if (!(await datastore.hasController(controllerId))) {
        return { stored: false };
    }

    const parsed = LenientMeasurementSchema.safeParse(rawPayload);
    if (!parsed.success) {
        return { stored: false };
    }

    await datastore.insertMeasurement(controllerId, parsed.data);
    const interval = (await datastore.getInterval(controllerId)) ?? 30;
    return { stored: true, retriggerAfterSec: interval };
}
