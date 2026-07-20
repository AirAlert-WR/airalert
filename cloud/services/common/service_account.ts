import { sql } from "./db.ts";
import { mqttConfig } from "./config.ts";
import { generateSalt, hashPassword } from "./crypto.ts";

/**
 * Ensure the internal MQTT service account exists in `mqtt_credentials` so the
 * broker (EMQX) can authenticate the ingest worker against the same Postgres
 * source it uses for devices. Idempotent — re-hashes on every boot to stay in
 * sync with the configured password.
 */
export async function ensureServiceAccount(): Promise<void> {
    const salt = generateSalt();
    const hash = await hashPassword(salt, mqttConfig.password);
    await sql`
        INSERT INTO mqtt_credentials (username, salt, password_hash, kind)
        VALUES (${mqttConfig.username}, ${salt}, ${hash}, 'service')
        ON CONFLICT (username)
        DO UPDATE SET salt = EXCLUDED.salt, password_hash = EXCLUDED.password_hash
    `;
}
