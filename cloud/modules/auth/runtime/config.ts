//! Runtime config for the auth middleware — reads the auth module's env bind
//! points. Cross-runtime (Deno for docker, node/Lambda for aws).
import { ENV } from "../module.ts";

function envRaw(key: string): string | undefined {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    return g.Deno?.env.get(key) ?? g.process?.env?.[key];
}
function env(key: string, fallback: string): string {
    return envRaw(key) ?? fallback;
}
function envBool(key: string, fallback: boolean): boolean {
    const v = envRaw(key);
    if (v === undefined) return fallback;
    return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

/** OIDC (FusionAuth/Cognito/…) settings for validating API bearer tokens. */
export const authConfig = {
    enabled: envBool(ENV.AUTH_ENABLED, true),
    issuer: env(ENV.OIDC_ISSUER, "http://localhost:9011"),
    audience: envRaw(ENV.OIDC_AUDIENCE),
};

/**
 * Shared device **bootstrap token** that gates the device-facing
 * `/config/bootstrap` fetch (first-boot provisioning). An empty value disables
 * device access — only operators (OIDC) may then download the bootstrap.
 */
export const bootstrapConfig = {
    token: env(ENV.BOOTSTRAP_TOKEN, "airalert-bootstrap"),
};
