//! Runtime config for the compute services — reads the compute module's own env
//! bind points. Cross-runtime (Deno for docker, node/Lambda for aws). The
//! datastore/broker/auth settings are read from those modules' own config.
import { ENV } from "../module.ts";

function envInt(key: string, fallback: number): number {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    const v = g.Deno?.env.get(key) ?? g.process?.env?.[key];
    return v === undefined ? fallback : Number.parseInt(v, 10);
}

export const serverConfig = {
    port: envInt(ENV.PORT, 8000),
};
