import postgres from "postgres";
import type {
    ControllerRecord,
    CreateControllerInput,
    Datastore,
    MqttCredential,
} from "@airalert/core";
import type { DataAirQuality, DataAirQualityStoredEntry } from "@airalert/shared";
import { dbConfig } from "../config.ts";

/** PostgreSQL adapter implementing the {@link Datastore} port (docker platform). */
export class PostgresDatastore implements Datastore {
    private readonly sql = postgres(dbConfig.url, { onnotice: () => {} });

    async init(): Promise<void> {
        const ddl = await Deno.readTextFile(new URL("./schema.sql", import.meta.url));
        await this.sql.unsafe(ddl);
    }

    async listControllerIds(): Promise<string[]> {
        const rows = await this.sql<{ id: string }[]>`SELECT id FROM controllers ORDER BY id`;
        return rows.map((r) => r.id);
    }

    async getController(id: string): Promise<ControllerRecord | null> {
        const rows = await this.sql<
            { id: string; name: string; interval: number; config_url: string }[]
        >`SELECT id, name, interval, config_url FROM controllers WHERE id = ${id}`;
        const row = rows[0];
        if (!row) return null;
        return { id: row.id, name: row.name, interval: row.interval, configUrl: row.config_url };
    }

    async hasController(id: string): Promise<boolean> {
        const rows = await this.sql`SELECT 1 FROM controllers WHERE id = ${id}`;
        return rows.length > 0;
    }

    async createController(input: CreateControllerInput): Promise<void> {
        await this.sql.begin(async (tx) => {
            await tx`
                INSERT INTO controllers (id, name, interval, config_url)
                VALUES (${input.id}, ${input.name}, ${input.interval}, ${input.configUrl})
            `;
            await tx`
                INSERT INTO mqtt_credentials (username, salt, password_hash, kind)
                VALUES (${input.credential.username}, ${input.credential.salt}, ${input.credential.passwordHash}, ${input.credential.kind})
            `;
        });
    }

    async updateControllerSettings(
        id: string,
        settings: { name: string; interval: number },
    ): Promise<boolean> {
        const rows = await this.sql`
            UPDATE controllers SET name = ${settings.name}, interval = ${settings.interval}
            WHERE id = ${id} RETURNING id
        `;
        return rows.length > 0;
    }

    async deleteController(id: string): Promise<void> {
        await this.sql.begin(async (tx) => {
            await tx`DELETE FROM controllers WHERE id = ${id}`;
            await tx`DELETE FROM mqtt_credentials WHERE username = ${id}`;
        });
    }

    async insertMeasurement(controllerId: string, data: Partial<DataAirQuality>): Promise<void> {
        await this.sql`
            INSERT INTO measurements (controller_id, pm2_5, pm10, co2, temperature, humidity)
            VALUES (
                ${controllerId},
                ${data.pm2_5 ?? null}, ${data.pm10 ?? null}, ${data.co2 ?? null},
                ${data.temperature ?? null}, ${data.humidity ?? null}
            )
        `;
    }

    async queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]> {
        const rows = await this.sql<
            {
                controller_id: string;
                ts: Date;
                pm2_5: number;
                pm10: number;
                co2: number;
                temperature: number;
                humidity: number;
            }[]
        >`
            SELECT controller_id, ts, pm2_5, pm10, co2, temperature, humidity
            FROM measurements WHERE ts BETWEEN ${fromISO} AND ${toISO} ORDER BY ts
        `;
        return rows.map((r) => ({
            controllerID: r.controller_id,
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

    async getInterval(id: string): Promise<number | null> {
        const rows = await this.sql<{ interval: number }[]>`
            SELECT interval FROM controllers WHERE id = ${id}
        `;
        return rows[0]?.interval ?? null;
    }

    async upsertCredential(cred: MqttCredential): Promise<void> {
        await this.sql`
            INSERT INTO mqtt_credentials (username, salt, password_hash, kind)
            VALUES (${cred.username}, ${cred.salt}, ${cred.passwordHash}, ${cred.kind})
            ON CONFLICT (username)
            DO UPDATE SET salt = EXCLUDED.salt, password_hash = EXCLUDED.password_hash
        `;
    }
}
