import { assertEquals, assertRejects } from "jsr:@std/assert@^1.0.0";
import type { DataAirQuality, DataAirQualityStoredEntry, Device, Slot } from "@airalert/shared";
import { BACKUP_VERSION, type InstanceBackup } from "@airalert/shared";
import type { BackupStore, Datastore } from "../ports.ts";
import { exportInstance, importInstance } from "./backup.ts";

/** In-memory AdminStore fake (Datastore + BackupStore), fidelity-preserving. */
class FakeAdminStore implements Datastore, BackupStore {
    devices = new Map<string, Device>();
    slots = new Map<string, Slot>();
    measurements: DataAirQualityStoredEntry[] = [];

    init() {
        return Promise.resolve();
    }
    // Datastore (only what the admin flow touches is meaningful)
    upsertDevice(input: { deviceId: string; target?: string }) {
        this.devices.set(input.deviceId, {
            id: input.deviceId,
            target: input.target ?? null,
            lastSeenISO: "now",
            online: true,
        });
        return Promise.resolve();
    }
    setDeviceStatus() {
        return Promise.resolve();
    }
    listDevices() {
        return Promise.resolve([...this.devices.values()]);
    }
    getDevice(id: string) {
        return Promise.resolve(this.devices.get(id) ?? null);
    }
    listSlots() {
        return Promise.resolve([...this.slots.values()]);
    }
    getSlot(id: string) {
        return Promise.resolve(this.slots.get(id) ?? null);
    }
    createSlot(input: { id: string; name: string; interval: number }) {
        this.slots.set(input.id, { ...input, deviceId: null });
        return Promise.resolve();
    }
    updateSlotSettings(id: string, s: { name: string; interval: number }) {
        const slot = this.slots.get(id);
        if (!slot) return Promise.resolve(false);
        this.slots.set(id, { ...slot, ...s });
        return Promise.resolve(true);
    }
    deleteSlot(id: string) {
        this.slots.delete(id);
        return Promise.resolve();
    }
    assignDevice(slotId: string, deviceId: string | null) {
        const slot = this.slots.get(slotId);
        if (!slot) return Promise.resolve(false);
        if (deviceId !== null) {
            for (const [k, v] of this.slots) if (v.deviceId === deviceId) this.slots.set(k, { ...v, deviceId: null });
        }
        this.slots.set(slotId, { ...this.slots.get(slotId)!, deviceId });
        return Promise.resolve(true);
    }
    slotForDevice(deviceId: string) {
        return Promise.resolve([...this.slots.values()].find((s) => s.deviceId === deviceId) ?? null);
    }
    insertMeasurement(deviceId: string, data: Partial<DataAirQuality>) {
        this.measurements.push({ controllerID: deviceId, timeStampISO: "now", data: data as DataAirQuality });
        return Promise.resolve();
    }
    queryMeasurements() {
        return Promise.resolve(this.measurements);
    }
    // BackupStore (verbatim / fidelity-preserving)
    exportMeasurements() {
        return Promise.resolve([...this.measurements]);
    }
    restoreDevice(device: Device) {
        this.devices.set(device.id, { ...device });
        return Promise.resolve();
    }
    restoreMeasurements(entries: DataAirQualityStoredEntry[]) {
        this.measurements.push(...entries);
        return Promise.resolve();
    }
    clearAll() {
        this.devices.clear();
        this.slots.clear();
        this.measurements = [];
        return Promise.resolve();
    }
}

function seed(): FakeAdminStore {
    const ds = new FakeAdminStore();
    ds.devices.set("dev-1", { id: "dev-1", target: "rpi", lastSeenISO: "2026-01-01T00:00:00.000Z", online: false });
    ds.slots.set("slot-1", { id: "slot-1", name: "Lounge", interval: 30, deviceId: "dev-1" });
    ds.slots.set("slot-2", { id: "slot-2", name: "Kitchen", interval: 15, deviceId: null });
    ds.measurements.push({
        controllerID: "dev-1",
        timeStampISO: "2026-01-01T00:00:05.000Z",
        data: { pm2_5: 12, pm10: 20, co2: 800, temperature: 21, humidity: 45 },
    });
    return ds;
}

Deno.test("export/import round-trip restores an exact replica onto a fresh store", async () => {
    const src = seed();
    const backup = await exportInstance(src, "2026-07-21T00:00:00.000Z");
    assertEquals(backup.version, BACKUP_VERSION);
    assertEquals(backup.devices.length, 1);
    assertEquals(backup.slots.length, 2);
    assertEquals(backup.measurements.length, 1);

    const dst = new FakeAdminStore();
    const counts = await importInstance(dst, backup, { clear: true });
    assertEquals(counts, { devices: 1, slots: 2, measurements: 1 });

    // Fidelity: device status/last-seen and the slot assignment are preserved.
    assertEquals((await dst.getDevice("dev-1"))?.online, false);
    assertEquals((await dst.getDevice("dev-1"))?.lastSeenISO, "2026-01-01T00:00:00.000Z");
    assertEquals((await dst.getSlot("slot-1"))?.deviceId, "dev-1");
    assertEquals((await dst.getSlot("slot-2"))?.deviceId, null);
    assertEquals((await dst.exportMeasurements())[0].timeStampISO, "2026-01-01T00:00:05.000Z");
});

Deno.test("import with clear replaces existing state instead of duplicating it", async () => {
    const target = seed(); // already has state
    const backup = await exportInstance(seed(), "2026-07-21T00:00:00.000Z");
    await importInstance(target, backup, { clear: true });
    // Cleared first, so no duplication despite identical ids/measurements.
    assertEquals((await target.listSlots()).length, 2);
    assertEquals((await target.exportMeasurements()).length, 1);
});

Deno.test("import into an existing slot updates it (merge, no clear)", async () => {
    const target = seed();
    const backup = await exportInstance(seed(), "2026-07-21T00:00:00.000Z");
    backup.slots[0].name = "Renamed"; // same id, new settings
    await importInstance(target, backup, { clear: false });
    assertEquals((await target.listSlots()).length, 2); // updated, not duplicated
    assertEquals((await target.getSlot("slot-1"))?.name, "Renamed");
});

Deno.test("import rejects an unsupported backup version", async () => {
    const backup: InstanceBackup = {
        version: BACKUP_VERSION + 1,
        exportedAtISO: "2026-07-21T00:00:00.000Z",
        devices: [],
        slots: [],
        measurements: [],
    };
    await assertRejects(() => importInstance(new FakeAdminStore(), backup, { clear: false }), Error, "Unsupported");
});
