import { NotFoundError, type MutableSlotSettings, type Slot } from "@airalert/shared";
import type { Datastore } from "../ports.ts";

/** All slots (with their assigned device id, if any). */
export function listSlots(datastore: Datastore): Promise<Slot[]> {
    return datastore.listSlots();
}

/** One slot (throws {@link NotFoundError} if absent). */
export async function getSlot(datastore: Datastore, id: string): Promise<Slot> {
    const slot = await datastore.getSlot(id);
    if (!slot) throw new NotFoundError(`Slot '${id}' not found`);
    return slot;
}

/** Create a slot with the given settings. `now` is injected for testability. */
export async function createSlot(
    datastore: Datastore,
    settings: MutableSlotSettings,
    now: number,
): Promise<string> {
    const id = `slot-${now}`;
    await datastore.createSlot({ id, name: settings.name, interval: settings.interval });
    return id;
}

/** Update a slot's settings (throws {@link NotFoundError} if absent). */
export async function updateSlot(
    datastore: Datastore,
    id: string,
    settings: MutableSlotSettings,
): Promise<void> {
    const ok = await datastore.updateSlotSettings(id, settings);
    if (!ok) throw new NotFoundError(`Slot '${id}' not found`);
}

/** Delete a slot (its device, if any, becomes available again). */
export function deleteSlot(datastore: Datastore, id: string): Promise<void> {
    return datastore.deleteSlot(id);
}

/**
 * Assign a device to a slot (or clear it with `null`). This is the operator's
 * approval step: an announced device does nothing until assigned.
 */
export async function assignDevice(
    datastore: Datastore,
    slotId: string,
    deviceId: string | null,
): Promise<void> {
    if (deviceId !== null && !(await datastore.getDevice(deviceId))) {
        throw new NotFoundError(`Device '${deviceId}' not found`);
    }
    const ok = await datastore.assignDevice(slotId, deviceId);
    if (!ok) throw new NotFoundError(`Slot '${slotId}' not found`);
}
