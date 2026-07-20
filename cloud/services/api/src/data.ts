import type {
    DataAirQuality,
    DataAirQualityForController,
    DataAirQualityForTime,
    DataAirQualityStoredEntry,
} from "@airalert/shared";
import { sql } from "../../common/db.ts";
import { getAllControllers } from "./controllers.ts";
import { createTimeSegmentsFromUntil, findClosestDataBefore } from "./data_time.ts";

/** Static guiding/reference values for the air quality metrics. */
export function getDataGuiding(): DataAirQuality {
    return { pm2_5: 25, pm10: 40, co2: 750, temperature: 20, humidity: 50 };
}

/**
 * Air quality per controller across `segments` evenly spaced points between
 * `untilTimestamp` and now. Where a controller lacks an exact reading at a
 * segment, the nearest earlier value is carried forward.
 */
export async function getDataForTime(
    untilTimestamp: string,
    segments: number,
): Promise<DataAirQualityForTime[]> {
    const timeNow = new Date().toISOString();

    const rows = await sql<
        {
            controller_id: string;
            ts: Date;
            pm2_5: number;
            pm10: number;
            co2: number;
            temperature: number;
            humidity: number;
        }[]
    >`
        SELECT controller_id, ts, pm2_5, pm10, co2, temperature, humidity
        FROM measurements
        WHERE ts BETWEEN ${untilTimestamp} AND ${timeNow}
        ORDER BY ts
    `;
    const entries: DataAirQualityStoredEntry[] = rows.map((r) => ({
        controllerID: r.controller_id,
        timeStampISO: r.ts.toISOString(),
        data: {
            pm2_5: r.pm2_5,
            pm10: r.pm10,
            co2: r.co2,
            temperature: r.temperature,
            humidity: r.humidity,
        },
    }));

    const controllerIDs = await getAllControllers();
    const timeSegments = createTimeSegmentsFromUntil(timeNow, untilTimestamp, segments);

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
