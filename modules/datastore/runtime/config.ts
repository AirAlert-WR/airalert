//! Runtime config for the datastore adapters — reads the module's env bind
//! points. Cross-runtime (Deno for docker, node/Lambda for aws).
import { ENV } from "../module.ts";

function env(key: string, fallback: string): string {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    return g.Deno?.env.get(key) ?? g.process?.env?.[key] ?? fallback;
}

/** docker (Postgres) connection. */
export const dbConfig = {
    url: env(ENV.DATABASE_URL, "postgres://airalert:airalert@localhost:5432/airalert"),
};

/** aws (DynamoDB) tables + region. */
export const awsConfig = {
    region: env("AWS_REGION", "eu-central-1"),
    devicesTable: env(ENV.DEVICES_TABLE, "AirAlertDevices"),
    slotsTable: env(ENV.SLOTS_TABLE, "AirAlertSlots"),
    measurementsTable: env(ENV.MEASUREMENTS_TABLE, "AirAlertMeasurements"),
};
