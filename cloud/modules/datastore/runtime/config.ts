//! Runtime config for the datastore adapter — reads the module's env bind point.
//! Cross-runtime (Deno for docker, node/Lambda for aws). Both platforms are now
//! PostgreSQL (a local container / Amazon RDS), so there is one connection URL.
import { ENV } from "../module.ts";

function env(key: string, fallback: string): string {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    return g.Deno?.env.get(key) ?? g.process?.env?.[key] ?? fallback;
}

/** PostgreSQL connection (docker container or Amazon RDS — same driver, same SQL). */
export const dbConfig = {
    url: env(ENV.DATABASE_URL, "postgres://airalert:airalert@localhost:5432/airalert"),
};
