import type { DataAirQualityStoredEntry } from "@airalert/shared";

/**
 * Pure helpers behind `GET /data/forTime`. Extracted from the former
 * `getDataForTime` Lambda so the (fiddly) time-alignment logic can be unit
 * tested without a database.
 */

/**
 * Split the range [untilISO, fromISO] into `segments` evenly spaced ISO
 * timestamps (ascending, starting at `untilISO`).
 */
export function createTimeSegmentsFromUntil(
    fromISO: string,
    untilISO: string,
    segments: number,
): string[] {
    const start = new Date(untilISO).getTime();
    const end = new Date(fromISO).getTime(); // now()
    const interval = (end - start) / segments;
    return Array.from({ length: segments }).map((_, i) =>
        new Date(start + i * interval).toISOString()
    );
}

/**
 * Find the measurement for `controllerID` closest to `timeISO`, preferring the
 * nearest entry at or before it, then the nearest after. If the controller has
 * no data at all, emit a zero-filled entry (emergency fallback, matching the
 * original behaviour) so every segment has a value per controller.
 */
export function findClosestDataBefore(
    entries: DataAirQualityStoredEntry[],
    controllerID: string,
    timeISO: string,
): DataAirQualityStoredEntry {
    const relevant = entries.filter((e) => e.controllerID === controllerID);

    if (relevant.length === 0) {
        return {
            timeStampISO: timeISO,
            controllerID,
            data: { pm2_5: 0, pm10: 0, co2: 0, temperature: 0, humidity: 0 },
        };
    }

    const beforeOrAt = relevant
        .filter((e) => e.timeStampISO <= timeISO)
        .sort((a, b) => b.timeStampISO.localeCompare(a.timeStampISO));
    if (beforeOrAt.length > 0) return beforeOrAt[0];

    const after = relevant
        .filter((e) => e.timeStampISO > timeISO)
        .sort((a, b) => a.timeStampISO.localeCompare(b.timeStampISO));
    if (after.length > 0) return after[0];

    throw new Error(
        `Unexpected: no entries found even though controller '${controllerID}' exists`,
    );
}
