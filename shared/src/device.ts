import { z } from "zod";

/**
 * Physical controller ("device") types.
 *
 * A device assigns itself a stable id on first init and announces itself to the
 * cloud over MQTT. The cloud tracks it and lets an operator assign it to a slot
 * (see {@link ./slot.ts}). Physical device ≠ logical configuration.
 */

/** A self-assigned, stable device identifier. */
export const DeviceIdSchema = z.string().min(1);
export type DeviceId = z.infer<typeof DeviceIdSchema>;

/**
 * Payload a device publishes on the registration topic when it comes online.
 *
 * @member deviceId the device's self-assigned id
 * @member target the controller target/platform (e.g. "rpi", "esp32")
 * @member firmware optional firmware/app version
 */
export const DeviceAnnounceSchema = z.object({
    deviceId: DeviceIdSchema,
    target: z.string().optional(),
    firmware: z.string().optional(),
});
export type DeviceAnnounce = z.infer<typeof DeviceAnnounceSchema>;

/** A physical controller as tracked by the cloud. */
export const DeviceSchema = z.object({
    id: DeviceIdSchema,
    target: z.string().nullable(),
    lastSeenISO: z.string().min(1),
    online: z.boolean(),
});
export type Device = z.infer<typeof DeviceSchema>;
