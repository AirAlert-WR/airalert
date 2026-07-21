import { z } from "zod";
import { DeviceIdSchema } from "./device.ts";

/**
 * Virtual "slot" — the cloud-based configuration a physical device is assigned
 * to. Decouples logical settings (name, measurement interval) from the physical
 * device that fills the slot.
 */

/** The writable settings of a slot. */
export const MutableSlotSettingsSchema = z.object({
    name: z.string().min(1),
    interval: z.number().int().positive().min(10),
});
export type MutableSlotSettings = z.infer<typeof MutableSlotSettingsSchema>;

/** A slot: its settings plus the assigned device id (null while unassigned). */
export const SlotSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    interval: z.number().int().positive().min(10),
    deviceId: DeviceIdSchema.nullable(),
});
export type Slot = z.infer<typeof SlotSchema>;
