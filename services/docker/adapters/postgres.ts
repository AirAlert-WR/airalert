import postgres from "postgres";
import type { BackupStore, Datastore } from "@airalert/core";
import type { DataAirQuality, DataAirQualityStoredEntry, Device, Slot } from "@airalert/shared";
import { dbConfig } from "../config.ts";
import type { CredentialStore, MqttCredential } from "./credential_store.ts";

/** Widest ISO range for an unbounded measurement export. */
const ISO_MIN = new Date(0).toISOString();
const ISO_MAX = "9999-12-31T23:59:59.999Z";

/**
 * PostgreSQL adapter (docker platform). Implements the {@link Datastore} port
 * (devices, slots, measurements), the {@link BackupStore} port (Admin CLI
 * backup/restore) plus the docker-local {@link CredentialStore} that backs
 * EMQX's Postgres authentication.
 */
export class PostgresDatastore implements Datastore, BackupStore, CredentialStore {
    private readonly sql = postgres(dbConfig.url, { onnotice: () => {} });

    async init(): Promise<void> {
        const ddl = await Deno.readTextFile(new URL("./schema.sql", import.meta.url));
        await this.sql.unsafe(ddl);
    }

    // --- Devices ---
    async upsertDevice(input: { deviceId: string; target?: string }): Promise<void> {
        await this.sql`
            INSERT INTO devices (id, target, last_seen, online)
            VALUES (${input.deviceId}, ${input.target ?? null}, now(), true)
            ON CONFLICT (id) DO UPDATE SET
                target = COALESCE(EXCLUDED.target, devices.target),
                last_seen = now(), online = true
        `;
    }
    async setDeviceStatus(deviceId: string, online: boolean): Promise<void> {
        await this.sql`UPDATE devices SET online = ${online}, last_seen = now() WHERE id = ${deviceId}`;
    }
    async listDevices(): Promise<Device[]> {
        const rows = await this.sql<
            { id: string; target: string | null; last_seen: Date; online: boolean }[]
        >`SELECT id, target, last_seen, online FROM devices ORDER BY id`;
        return rows.map((r) => ({
            id: r.id,
            target: r.target,
            lastSeenISO: r.last_seen.toISOString(),
            online: r.online,
        }));
    }
    async getDevice(deviceId: string): Promise<Device | null> {
        const rows = await this.sql<
            { id: string; target: string | null; last_seen: Date; online: boolean }[]
        >`SELECT id, target, last_seen, online FROM devices WHERE id = ${deviceId}`;
        const r = rows[0];
        return r ? { id: r.id, target: r.target, lastSeenISO: r.last_seen.toISOString(), online: r.online } : null;
    }

    // --- Slots ---
    private slotFrom(r: { id: string; name: string; interval_sec: number; device_id: string | null }): Slot {
        return { id: r.id, name: r.name, interval: r.interval_sec, deviceId: r.device_id };
    }
    async listSlots(): Promise<Slot[]> {
        const rows = await this.sql<
            { id: string; name: string; interval_sec: number; device_id: string | null }[]
        >`SELECT id, name, interval_sec, device_id FROM slots ORDER BY id`;
        return rows.map((r) => this.slotFrom(r));
    }
    async getSlot(slotId: string): Promise<Slot | null> {
        const rows = await this.sql<
            { id: string; name: string; interval_sec: number; device_id: string | null }[]
        >`SELECT id, name, interval_sec, device_id FROM slots WHERE id = ${slotId}`;
        return rows[0] ? this.slotFrom(rows[0]) : null;
    }
    async createSlot(input: { id: string; name: string; interval: number }): Promise<void> {
        await this.sql`
            INSERT INTO slots (id, name, interval_sec) VALUES (${input.id}, ${input.name}, ${input.interval})
        `;
    }
    async updateSlotSettings(slotId: string, s: { name: string; interval: number }): Promise<boolean> {
        const rows = await this.sql`
            UPDATE slots SET name = ${s.name}, interval_sec = ${s.interval} WHERE id = ${slotId} RETURNING id
        `;
        return rows.length > 0;
    }
    async deleteSlot(slotId: string): Promise<void> {
        await this.sql`DELETE FROM slots WHERE id = ${slotId}`;
    }
    async assignDevice(slotId: string, deviceId: string | null): Promise<boolean> {
        // A device fills at most one slot: clear it elsewhere first.
        if (deviceId !== null) {
            await this.sql`UPDATE slots SET device_id = NULL WHERE device_id = ${deviceId}`;
        }
        const rows = await this.sql`
            UPDATE slots SET device_id = ${deviceId} WHERE id = ${slotId} RETURNING id
        `;
        return rows.length > 0;
    }
    async slotForDevice(deviceId: string): Promise<Slot | null> {
        const rows = await this.sql<
            { id: string; name: string; interval_sec: number; device_id: string | null }[]
        >`SELECT id, name, interval_sec, device_id FROM slots WHERE device_id = ${deviceId}`;
        return rows[0] ? this.slotFrom(rows[0]) : null;
    }

    // --- Measurements ---
    async insertMeasurement(deviceId: string, data: Partial<DataAirQuality>): Promise<void> {
        await this.sql`
            INSERT INTO measurements (device_id, pm2_5, pm10, co2, temperature, humidity)
            VALUES (${deviceId}, ${data.pm2_5 ?? null}, ${data.pm10 ?? null}, ${data.co2 ?? null},
                    ${data.temperature ?? null}, ${data.humidity ?? null})
        `;
    }
    async queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]> {
        const rows = await this.sql<
            {
                device_id: string;
                ts: Date;
                pm2_5: number;
                pm10: number;
                co2: number;
                temperature: number;
                humidity: number;
            }[]
        >`
            SELECT device_id, ts, pm2_5, pm10, co2, temperature, humidity
            FROM measurements WHERE ts BETWEEN ${fromISO} AND ${toISO} ORDER BY ts
        `;
        return rows.map((r) => ({
            controllerID: r.device_id,
            timeStampISO: r.ts.toISOString(),
            data: {
                pm2_5: r.pm2_5,
                pm10: r.pm10,
                co2: r.co2,
                temperature: r.temperature,
                humidity: r.humidity,
            },
        }));
    }

    // --- BackupStore (Admin CLI portable instances) ---
    exportMeasurements(): Promise<DataAirQualityStoredEntry[]> {
        return this.queryMeasurements(ISO_MIN, ISO_MAX);
    }
    async restoreDevice(device: Device): Promise<void> {
        await this.sql`
            INSERT INTO devices (id, target, last_seen, online)
            VALUES (${device.id}, ${device.target}, ${device.lastSeenISO}, ${device.online})
            ON CONFLICT (id) DO UPDATE SET
                target = EXCLUDED.target, last_seen = EXCLUDED.last_seen, online = EXCLUDED.online
        `;
    }
    async restoreMeasurements(entries: DataAirQualityStoredEntry[]): Promise<void> {
        for (const e of entries) {
            await this.sql`
                INSERT INTO measurements (device_id, ts, pm2_5, pm10, co2, temperature, humidity)
                VALUES (${e.controllerID}, ${e.timeStampISO}, ${e.data.pm2_5 ?? null},
                        ${e.data.pm10 ?? null}, ${e.data.co2 ?? null},
                        ${e.data.temperature ?? null}, ${e.data.humidity ?? null})
            `;
        }
    }
    async clearAll(): Promise<void> {
        // Broker credentials are intentionally left intact (regenerated on boot).
        await this.sql`TRUNCATE measurements, slots, devices RESTART IDENTITY CASCADE`;
    }

    /** Release the connection pool (CLI/one-shot use). */
    close(): Promise<void> {
        return this.sql.end();
    }

    // --- CredentialStore (docker-local, for EMQX auth) ---
    async upsertCredential(cred: MqttCredential): Promise<void> {
        await this.sql`
            INSERT INTO mqtt_credentials (username, salt, password_hash, kind)
            VALUES (${cred.username}, ${cred.salt}, ${cred.passwordHash}, ${cred.kind})
            ON CONFLICT (username) DO UPDATE SET salt = EXCLUDED.salt, password_hash = EXCLUDED.password_hash
        `;
    }
    async deleteCredential(username: string): Promise<void> {
        await this.sql`DELETE FROM mqtt_credentials WHERE username = ${username}`;
    }
}
