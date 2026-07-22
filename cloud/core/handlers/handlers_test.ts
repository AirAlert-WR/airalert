import { assert, assertEquals, assertRejects } from "jsr:@std/assert@^1.0.0";
import { NotFoundError } from "@airalert/shared";
import type { DataAirQuality, Device, Slot } from "@airalert/shared";
import type { Datastore } from "../ports.ts";
import { handleAnnounce, listDevices, setDeviceOnline } from "./devices.ts";
import { assignDevice, createSlot, getSlot, updateSlot } from "./slots.ts";
import { handleMeasurement } from "./ingest.ts";

/** In-memory Datastore fake for the registration model. */
class FakeDatastore implements Datastore {
    devices = new Map<string, Device>();
    slots = new Map<string, Slot>();
    measurements: { id: string; data: Partial<DataAirQuality> }[] = [];

    init() {
        return Promise.resolve();
    }
    upsertDevice(input: { deviceId: string; target?: string }) {
        this.devices.set(input.deviceId, {
            id: input.deviceId,
            target: input.target ?? null,
            lastSeenISO: "2026-01-01T00:00:00.000Z",
            online: true,
        });
        return Promise.resolve();
    }
    setDeviceStatus(deviceId: string, online: boolean) {
        const d = this.devices.get(deviceId);
        if (d) this.devices.set(deviceId, { ...d, online });
        return Promise.resolve();
    }
    listDevices() {
        return Promise.resolve([...this.devices.values()]);
    }
    getDevice(deviceId: string) {
        return Promise.resolve(this.devices.get(deviceId) ?? null);
    }
    listSlots() {
        return Promise.resolve([...this.slots.values()]);
    }
    getSlot(slotId: string) {
        return Promise.resolve(this.slots.get(slotId) ?? null);
    }
    createSlot(input: { id: string; name: string; interval: number }) {
        this.slots.set(input.id, { ...input, deviceId: null });
        return Promise.resolve();
    }
    updateSlotSettings(slotId: string, s: { name: string; interval: number }) {
        const slot = this.slots.get(slotId);
        if (!slot) return Promise.resolve(false);
        this.slots.set(slotId, { ...slot, ...s });
        return Promise.resolve(true);
    }
    deleteSlot(slotId: string) {
        this.slots.delete(slotId);
        return Promise.resolve();
    }
    assignDevice(slotId: string, deviceId: string | null) {
        const slot = this.slots.get(slotId);
        if (!slot) return Promise.resolve(false);
        this.slots.set(slotId, { ...slot, deviceId });
        return Promise.resolve(true);
    }
    slotForDevice(deviceId: string) {
        return Promise.resolve([...this.slots.values()].find((s) => s.deviceId === deviceId) ?? null);
    }
    insertMeasurement(deviceId: string, data: Partial<DataAirQuality>) {
        this.measurements.push({ id: deviceId, data });
        return Promise.resolve();
    }
    queryMeasurements() {
        return Promise.resolve([]);
    }
}

Deno.test("handleAnnounce registers a device; listDevices/setStatus reflect it", async () => {
    const ds = new FakeDatastore();
    assertEquals((await handleAnnounce(ds, { deviceId: "dev-1", target: "rpi" })).registered, true);
    assertEquals((await handleAnnounce(ds, { nope: true })).registered, false); // invalid payload
    const devices = await listDevices(ds);
    assertEquals(devices.length, 1);
    assert(devices[0].online);
    await setDeviceOnline(ds, "dev-1", false);
    assertEquals((await ds.getDevice("dev-1"))?.online, false);
});

Deno.test("slot CRUD + assignment honour existence", async () => {
    const ds = new FakeDatastore();
    await assertRejects(() => getSlot(ds, "nope"), NotFoundError);
    await assertRejects(() => updateSlot(ds, "nope", { name: "x", interval: 10 }), NotFoundError);

    const slotId = await createSlot(ds, { name: "Living room", interval: 15 }, 1000);
    assertEquals(slotId, "slot-1000");
    await updateSlot(ds, slotId, { name: "Lounge", interval: 20 });
    assertEquals((await getSlot(ds, slotId)).name, "Lounge");

    // Assigning a non-existent device fails; a real one works.
    await assertRejects(() => assignDevice(ds, slotId, "ghost"), NotFoundError);
    await handleAnnounce(ds, { deviceId: "dev-1" });
    await assignDevice(ds, slotId, "dev-1");
    assertEquals((await getSlot(ds, slotId)).deviceId, "dev-1");
});

Deno.test("handleMeasurement: known device stored; interval only when slotted", async () => {
    const ds = new FakeDatastore();
    const good = { pm2_5: 12, pm10: 20, co2: 800, temperature: 21, humidity: 45 };

    // Unknown device -> ignored.
    assertEquals((await handleMeasurement(ds, "dev-1", good)).stored, false);

    await handleAnnounce(ds, { deviceId: "dev-1" });
    // Known but unassigned -> stored, no retrigger.
    const unassigned = await handleMeasurement(ds, "dev-1", good);
    assertEquals(unassigned.stored, true);
    assertEquals(unassigned.retriggerAfterSec, undefined);

    // Assigned to a slot -> stored + retrigger at the slot interval.
    const slotId = await createSlot(ds, { name: "A", interval: 25 }, 2000);
    await assignDevice(ds, slotId, "dev-1");
    const assigned = await handleMeasurement(ds, "dev-1", good);
    assertEquals(assigned.retriggerAfterSec, 25);

    // Invalid payload -> not stored.
    assertEquals((await handleMeasurement(ds, "dev-1", { pm2_5: "oops" })).stored, false);
});
