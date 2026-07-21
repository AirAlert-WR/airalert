import { DeviceAnnounceSchema, type Device } from "@airalert/shared";
import type { Datastore } from "../ports.ts";

/** Handle a device announce (from the `registration` MQTT topic). */
export async function handleAnnounce(
    datastore: Datastore,
    rawPayload: unknown,
): Promise<{ registered: boolean }> {
    const parsed = DeviceAnnounceSchema.safeParse(rawPayload);
    if (!parsed.success) return { registered: false };
    await datastore.upsertDevice({ deviceId: parsed.data.deviceId, target: parsed.data.target });
    return { registered: true };
}

/** Update a device's online/offline status (from its retained status topic). */
export function setDeviceOnline(
    datastore: Datastore,
    deviceId: string,
    online: boolean,
): Promise<void> {
    return datastore.setDeviceStatus(deviceId, online);
}

/** All known devices (announced), with online status. */
export function listDevices(datastore: Datastore): Promise<Device[]> {
    return datastore.listDevices();
}
