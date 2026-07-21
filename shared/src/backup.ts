import { z } from "zod";
import { DataAirQualityStoredEntrySchema } from "./data.ts";
import { DeviceSchema } from "./device.ts";
import { SlotSchema } from "./slot.ts";

/**
 * Portable instance snapshot produced/consumed by the Admin CLI.
 *
 * It captures the state that must survive a re-deploy — the physical devices,
 * the logical slots (with their assignments) and the measurement history — in a
 * platform-neutral shape, so an instance can be exported from one platform
 * (e.g. docker/Postgres) and restored onto another (e.g. AWS/DynamoDB).
 */

/** Bumped whenever the backup shape changes incompatibly (import guards on it). */
export const BACKUP_VERSION = 1;

export const InstanceBackupSchema = z.object({
    version: z.number().int().positive(),
    exportedAtISO: z.string().min(1),
    devices: z.array(DeviceSchema),
    slots: z.array(SlotSchema),
    measurements: z.array(DataAirQualityStoredEntrySchema),
});
/** A full, portable instance backup. */
export type InstanceBackup = z.infer<typeof InstanceBackupSchema>;
