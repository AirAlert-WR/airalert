import type {
    DataAirQuality,
    DataAirQualityForController,
    DataAirQualityForTime,
} from "@airalert/shared";
import type { Datastore } from "../ports.ts";
import { createTimeSegmentsFromUntil, findClosestDataBefore } from "./data_time.ts";

/** Static guiding/reference values for the air quality metrics. */
export function getDataGuiding(): DataAirQuality {
    return { pm2_5: 25, pm10: 40, co2: 750, temperature: 20, humidity: 50 };
}

/**
 * Air quality per **assigned device** across `segments` evenly spaced points
 * between `untilTimestamp` and `nowISO` (entries are keyed by device id; the
 * frontend maps devices to their slot names). `nowISO` is injected for testability.
 */
export async function getDataForTime(
    datastore: Datastore,
    untilTimestamp: string,
    segments: number,
    nowISO: string,
): Promise<DataAirQualityForTime[]> {
    const entries = await datastore.queryMeasurements(untilTimestamp, nowISO);
    const deviceIds = (await datastore.listSlots())
        .map((s) => s.deviceId)
        .filter((d): d is string => d !== null);
    const timeSegments = createTimeSegmentsFromUntil(nowISO, untilTimestamp, segments);

    const result: DataAirQualityForTime[] = [];
    for (const timeISO of timeSegments) {
        const entriesForTime: DataAirQualityForController[] = [];
        for (const deviceId of deviceIds) {
            const found = findClosestDataBefore(entries, deviceId, timeISO);
            entriesForTime.push({ controllerID: found.controllerID, data: found.data });
        }
        result.push({ timeStampISO: timeISO, entries: entriesForTime });
    }
    return result;
}
