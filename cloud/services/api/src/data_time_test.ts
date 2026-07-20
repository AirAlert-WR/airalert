import { assertEquals } from "jsr:@std/assert@^1.0.0";
import type { DataAirQualityStoredEntry } from "@airalert/shared";
import { createTimeSegmentsFromUntil, findClosestDataBefore } from "./data_time.ts";

const zero = { pm2_5: 0, pm10: 0, co2: 0, temperature: 0, humidity: 0 };

function entry(id: string, ts: string, co2: number): DataAirQualityStoredEntry {
    return { controllerID: id, timeStampISO: ts, data: { ...zero, co2 } };
}

Deno.test("createTimeSegmentsFromUntil: evenly spaced, ascending, starts at until", () => {
    const from = "2026-01-01T01:00:00.000Z";
    const until = "2026-01-01T00:00:00.000Z";
    const segs = createTimeSegmentsFromUntil(from, until, 4);
    assertEquals(segs.length, 4);
    assertEquals(segs[0], until);
    assertEquals(segs[1], "2026-01-01T00:15:00.000Z");
    assertEquals(segs[2], "2026-01-01T00:30:00.000Z");
    assertEquals(segs[3], "2026-01-01T00:45:00.000Z");
});

Deno.test("findClosestDataBefore: prefers nearest entry at or before the time", () => {
    const entries = [
        entry("c1", "2026-01-01T00:00:00.000Z", 100),
        entry("c1", "2026-01-01T00:30:00.000Z", 200),
        entry("c1", "2026-01-01T01:00:00.000Z", 300),
    ];
    const found = findClosestDataBefore(entries, "c1", "2026-01-01T00:45:00.000Z");
    assertEquals(found.data.co2, 200);
});

Deno.test("findClosestDataBefore: exact match wins", () => {
    const entries = [
        entry("c1", "2026-01-01T00:30:00.000Z", 200),
        entry("c1", "2026-01-01T01:00:00.000Z", 300),
    ];
    assertEquals(findClosestDataBefore(entries, "c1", "2026-01-01T01:00:00.000Z").data.co2, 300);
});

Deno.test("findClosestDataBefore: falls back to nearest entry after when none before", () => {
    const entries = [entry("c1", "2026-01-01T02:00:00.000Z", 500)];
    assertEquals(findClosestDataBefore(entries, "c1", "2026-01-01T00:00:00.000Z").data.co2, 500);
});

Deno.test("findClosestDataBefore: zero-fills when controller has no data", () => {
    const found = findClosestDataBefore([], "ghost", "2026-01-01T00:00:00.000Z");
    assertEquals(found.controllerID, "ghost");
    assertEquals(found.data, zero);
});

Deno.test("findClosestDataBefore: ignores other controllers", () => {
    const entries = [entry("other", "2026-01-01T00:00:00.000Z", 999)];
    const found = findClosestDataBefore(entries, "c1", "2026-01-01T00:00:00.000Z");
    assertEquals(found.data, zero); // no c1 data -> zero fill, not other's 999
});
