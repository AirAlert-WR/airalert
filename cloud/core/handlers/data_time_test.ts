import { assertEquals } from "jsr:@std/assert@^1.0.0";
import type { DataAirQualityStoredEntry } from "@airalert/shared";
import { createTimeSegmentsFromUntil, findClosestDataBefore } from "./data_time.ts";

const zero = { pm2_5: 0, pm10: 0, co2: 0, temperature: 0, humidity: 0 };
function entry(id: string, ts: string, co2: number): DataAirQualityStoredEntry {
    return { controllerID: id, timeStampISO: ts, data: { ...zero, co2 } };
}

Deno.test("createTimeSegmentsFromUntil: evenly spaced, ascending, starts at until", () => {
    const segs = createTimeSegmentsFromUntil(
        "2026-01-01T01:00:00.000Z",
        "2026-01-01T00:00:00.000Z",
        4,
    );
    assertEquals(segs, [
        "2026-01-01T00:00:00.000Z",
        "2026-01-01T00:15:00.000Z",
        "2026-01-01T00:30:00.000Z",
        "2026-01-01T00:45:00.000Z",
    ]);
});

Deno.test("findClosestDataBefore: nearest at/before, then after, then zero-fill", () => {
    const e = [
        entry("c1", "2026-01-01T00:00:00.000Z", 100),
        entry("c1", "2026-01-01T00:30:00.000Z", 200),
        entry("c1", "2026-01-01T01:00:00.000Z", 300),
    ];
    assertEquals(findClosestDataBefore(e, "c1", "2026-01-01T00:45:00.000Z").data.co2, 200);
    assertEquals(findClosestDataBefore(e, "c1", "2026-01-01T01:00:00.000Z").data.co2, 300);
    assertEquals(
        findClosestDataBefore([entry("c1", "2026-01-01T02:00:00.000Z", 500)], "c1", "2026-01-01T00:00:00.000Z").data.co2,
        500,
    );
    assertEquals(findClosestDataBefore([], "ghost", "2026-01-01T00:00:00.000Z").data, zero);
});
