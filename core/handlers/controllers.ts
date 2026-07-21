import {
    ConflictError,
    type ControllerCloudSettings,
    type MutableControllerCloudSettings,
    NotFoundError,
} from "@airalert/shared";
import type { Services } from "../ports.ts";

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
 * Register a new controller: provision its broker access + config archive
 * (platform-specific), upload the archive, and persist the metadata. `now` is
 * injected for determinism/testability.
 */
export async function addController(
    svc: Services,
    settings: MutableControllerCloudSettings,
    now: number,
): Promise<string> {
    const id = `controller-${now}`;

    const { configArchive } = await svc.provisioner.provision(id);
    const configUrl = await svc.objectStore.putConfigArchive(`devices/${id}.zip`, configArchive);

    try {
        await svc.datastore.createController({
            id,
            name: settings.name,
            interval: settings.interval,
            configUrl,
        });
    } catch (e) {
        // Roll back the archive + provisioning if persistence failed.
        await svc.objectStore.deleteObject(`devices/${id}.zip`).catch(() => {});
        await svc.provisioner.deprovision(id).catch(() => {});
        if (e instanceof Error && /(duplicate|exists|unique|conditional)/i.test(e.message)) {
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

/** Delete a controller, its config archive, its broker access and measurements. */
export async function delController(svc: Services, id: string): Promise<void> {
    const existing = await svc.datastore.getController(id);
    if (!existing) throw new NotFoundError(`Controller '${id}' not found`);

    const key = svc.objectStore.keyFromUrl(existing.configUrl);
    if (key) await svc.objectStore.deleteObject(key).catch(() => {});

    await svc.provisioner.deprovision(id);
    await svc.datastore.deleteController(id);
}
