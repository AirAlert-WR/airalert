import type {
    DataAirQuality,
    DataAirQualityForController,
    DataAirQualityForTime,
} from "@airalert/shared";
import type { Services } from "../ports.ts";
import { createTimeSegmentsFromUntil, findClosestDataBefore } from "./data_time.ts";

/** Static guiding/reference values for the air quality metrics. */
export function getDataGuiding(): DataAirQuality {
    return { pm2_5: 25, pm10: 40, co2: 750, temperature: 20, humidity: 50 };
}

/**
 * Air quality per controller across `segments` evenly spaced points between
 * `untilTimestamp` and `nowISO`. Where a controller lacks an exact reading at a
 * segment, the nearest earlier value is carried forward. `nowISO` is injected
 * for determinism/testability.
 */
export async function getDataForTime(
    svc: Services,
    untilTimestamp: string,
    segments: number,
    nowISO: string,
): Promise<DataAirQualityForTime[]> {
    const entries = await svc.datastore.queryMeasurements(untilTimestamp, nowISO);
    const controllerIDs = await svc.datastore.listControllerIds();
    const timeSegments = createTimeSegmentsFromUntil(nowISO, untilTimestamp, segments);

    const result: DataAirQualityForTime[] = [];
    for (const timeISO of timeSegments) {
        const entriesForTime: DataAirQualityForController[] = [];
        for (const controllerID of controllerIDs) {
            const found = findClosestDataBefore(entries, controllerID, timeISO);
            entriesForTime.push({ controllerID: found.controllerID, data: found.data });
        }
        result.push({ timeStampISO: timeISO, entries: entriesForTime });
    }
    return result;
}
