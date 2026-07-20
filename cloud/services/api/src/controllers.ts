import {
    type ControllerCloudSettings,
    ConflictError,
    type MutableControllerCloudSettings,
    NotFoundError,
} from "@airalert/shared";
import { sql } from "../../common/db.ts";
import { newDeviceCredentials } from "../../common/crypto.ts";
import { deleteObject, keyFromUrl, putConfigArchive } from "../../common/storage.ts";
import { buildConfigArchive } from "./config_archive.ts";

/** All registered controller ids. */
export async function getAllControllers(): Promise<string[]> {
    const rows = await sql<{ id: string }[]>`SELECT id FROM controllers ORDER BY id`;
    return rows.map((r) => r.id);
}

/** Full settings for one controller (throws {@link NotFoundError} if absent). */
export async function getController(controllerID: string): Promise<ControllerCloudSettings> {
    const rows = await sql<
        { id: string; name: string; interval: number; config_url: string }[]
    >`SELECT id, name, interval, config_url FROM controllers WHERE id = ${controllerID}`;
    const row = rows[0];
    if (!row) throw new NotFoundError(`Controller '${controllerID}' not found`);
    return {
        id: row.id,
        configURL: row.config_url,
        settings: { name: row.name, interval: row.interval },
    };
}

/**
 * Register a new controller: generate broker credentials, build and upload its
 * config archive, and persist the row. Replaces the former IoT thing creation +
 * certificate issuance + S3 upload + device-shadow write.
 */
export async function addController(settings: MutableControllerCloudSettings): Promise<string> {
    const id = `controller-${Date.now()}`;
    const { password, salt, hash } = await newDeviceCredentials();

    // Build + upload the device config archive.
    const archive = await buildConfigArchive(id, id, password);
    const configURL = await putConfigArchive(`devices/${id}.zip`, archive);

    try {
        await sql.begin(async (tx) => {
            await tx`
                INSERT INTO controllers (id, name, interval, config_url)
                VALUES (${id}, ${settings.name}, ${settings.interval}, ${configURL})
            `;
            await tx`
                INSERT INTO mqtt_credentials (username, salt, password_hash, kind)
                VALUES (${id}, ${salt}, ${hash}, 'controller')
            `;
        });
    } catch (e) {
        // Roll back the uploaded archive if the insert failed.
        await deleteObject(`devices/${id}.zip`).catch(() => {});
        if (e instanceof Error && /duplicate key/i.test(e.message)) {
            throw new ConflictError(`Controller '${id}' already exists`);
        }
        throw e;
    }
    return id;
}

/** Update a controller's mutable settings (throws {@link NotFoundError} if absent). */
export async function modController(
    controllerID: string,
    settings: MutableControllerCloudSettings,
): Promise<void> {
    const rows = await sql`
        UPDATE controllers
        SET name = ${settings.name}, interval = ${settings.interval}
        WHERE id = ${controllerID}
        RETURNING id
    `;
    if (rows.length === 0) throw new NotFoundError(`Controller '${controllerID}' not found`);
}

/** Delete a controller, its config archive and (cascading) its measurements. */
export async function delController(controllerID: string): Promise<void> {
    const existing = await getController(controllerID); // throws if absent

    const key = keyFromUrl(existing.configURL);
    if (key) await deleteObject(key).catch(() => {});

    await sql.begin(async (tx) => {
        await tx`DELETE FROM controllers WHERE id = ${controllerID}`;
        await tx`DELETE FROM mqtt_credentials WHERE username = ${controllerID}`;
    });
}
