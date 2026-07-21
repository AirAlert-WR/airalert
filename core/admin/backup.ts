import { BACKUP_VERSION, type InstanceBackup } from "@airalert/shared";
import type { BackupStore, Datastore } from "../ports.ts";

/** An adapter usable by the Admin CLI: the runtime port plus backup ops. */
export type AdminStore = Datastore & BackupStore;

/** How many records of each kind an import touched. */
export interface ImportCounts {
    devices: number;
    slots: number;
    measurements: number;
}

/**
 * Export the full instance state into a portable, versioned snapshot.
 * Reads devices/slots via the {@link Datastore} port and the complete
 * measurement history via {@link BackupStore.exportMeasurements}.
 */
export async function exportInstance(store: AdminStore, nowISO: string): Promise<InstanceBackup> {
    const [devices, slots, measurements] = await Promise.all([
        store.listDevices(),
        store.listSlots(),
        store.exportMeasurements(),
    ]);
    return { version: BACKUP_VERSION, exportedAtISO: nowISO, devices, slots, measurements };
}

/**
 * Restore a snapshot into a datastore.
 *
 * Idempotent by id: devices are upserted verbatim, slots are created-or-updated
 * and (re)assigned, measurements are appended with their original timestamps.
 * With `clear`, the target is wiped first for an exact replica; without it the
 * snapshot is merged on top of whatever is already there.
 *
 * Order matters: devices precede slots (slots reference a device) which precede
 * measurements (keyed by device).
 */
export async function importInstance(
    store: AdminStore,
    backup: InstanceBackup,
    opts: { clear: boolean },
): Promise<ImportCounts> {
    if (backup.version !== BACKUP_VERSION) {
        throw new Error(
            `Unsupported backup version ${backup.version} (this build expects ${BACKUP_VERSION})`,
        );
    }

    if (opts.clear) await store.clearAll();

    for (const device of backup.devices) {
        await store.restoreDevice(device);
    }

    for (const slot of backup.slots) {
        const exists = await store.getSlot(slot.id);
        if (exists) {
            await store.updateSlotSettings(slot.id, { name: slot.name, interval: slot.interval });
        } else {
            await store.createSlot({ id: slot.id, name: slot.name, interval: slot.interval });
        }
        // assignDevice handles both a device id and null (clearing an assignment).
        await store.assignDevice(slot.id, slot.deviceId);
    }

    await store.restoreMeasurements(backup.measurements);

    return {
        devices: backup.devices.length,
        slots: backup.slots.length,
        measurements: backup.measurements.length,
    };
}
