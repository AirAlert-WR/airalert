import {
    ConflictError,
    type ControllerCloudSettings,
    type MutableControllerCloudSettings,
    NotFoundError,
} from "@airalert/shared";
import type { Services } from "../ports.ts";
import { newDeviceCredentials } from "../credentials.ts";
import { buildConfigArchive } from "../config_archive.ts";

/** All registered controller ids. */
export function getAllControllers(svc: Services): Promise<string[]> {
    return svc.datastore.listControllerIds();
}

/** Full settings for one controller (throws {@link NotFoundError} if absent). */
export async function getController(svc: Services, id: string): Promise<ControllerCloudSettings> {
    const r = await svc.datastore.getController(id);
    if (!r) throw new NotFoundError(`Controller '${id}' not found`);
    return { id: r.id, configURL: r.configUrl, settings: { name: r.name, interval: r.interval } };
}

/**
 * Register a new controller: generate broker credentials, build + upload its
 * per-session config archive, and persist the record (atomically with the
 * credential in the adapter). `now` is injected for determinism/testability.
 */
export async function addController(
    svc: Services,
    settings: MutableControllerCloudSettings,
    now: number,
): Promise<string> {
    const id = `controller-${now}`;
    const { password, salt, hash } = await newDeviceCredentials();

    const archive = await buildConfigArchive(id, id, password, svc.deviceMqtt);
    const configUrl = await svc.objectStore.putConfigArchive(`devices/${id}.zip`, archive);

    try {
        await svc.datastore.createController({
            id,
            name: settings.name,
            interval: settings.interval,
            configUrl,
            credential: { username: id, salt, passwordHash: hash, kind: "controller" },
        });
    } catch (e) {
        // Roll back the uploaded archive if persistence failed.
        await svc.objectStore.deleteObject(`devices/${id}.zip`).catch(() => {});
        if (e instanceof Error && /(duplicate|exists|unique)/i.test(e.message)) {
            throw new ConflictError(`Controller '${id}' already exists`);
        }
        throw e;
    }
    return id;
}

/** Update a controller's mutable settings (throws {@link NotFoundError} if absent). */
export async function modController(
    svc: Services,
    id: string,
    settings: MutableControllerCloudSettings,
): Promise<void> {
    const ok = await svc.datastore.updateControllerSettings(id, settings);
    if (!ok) throw new NotFoundError(`Controller '${id}' not found`);
}

/** Delete a controller, its config archive and (cascading) its measurements. */
export async function delController(svc: Services, id: string): Promise<void> {
    const existing = await svc.datastore.getController(id);
    if (!existing) throw new NotFoundError(`Controller '${id}' not found`);

    const key = svc.objectStore.keyFromUrl(existing.configUrl);
    if (key) await svc.objectStore.deleteObject(key).catch(() => {});

    await svc.datastore.deleteController(id);
}
