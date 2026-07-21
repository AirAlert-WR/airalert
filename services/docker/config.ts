/**
 * Runtime configuration for the docker platform's services, read from the
 * environment (injected by Pulumi / a local `.env`).
 */

function env(key: string, fallback?: string): string {
    const v = Deno.env.get(key) ?? fallback;
    if (v === undefined) throw new Error(`Missing required environment variable: ${key}`);
    return v;
}
function envInt(key: string, fallback: number): number {
    const v = Deno.env.get(key);
    return v === undefined ? fallback : Number.parseInt(v, 10);
}
function envBool(key: string, fallback: boolean): boolean {
    const v = Deno.env.get(key);
    if (v === undefined) return fallback;
    return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export const dbConfig = {
    url: env("DATABASE_URL", "postgres://airalert:airalert@localhost:5432/airalert"),
};

/** MQTT service account (the ingest worker). */
export const mqttConfig = {
    url: env("MQTT_URL", "mqtt://localhost:1883"),
    username: env("MQTT_USERNAME", "airalert-service"),
    password: env("MQTT_PASSWORD", "airalert-service"),
};

/**
 * Shared **registration** credential every device carries in its broker
 * bootstrap. Devices connect with it and self-announce; an operator approves by
 * assigning the device to a slot.
 */
export const registrationConfig = {
    username: env("REGISTRATION_USERNAME", "airalert-device"),
    password: env("REGISTRATION_PASSWORD", "airalert-device"),
};

/**
 * Shared device **bootstrap token** that gates the device-facing
 * `/config/bootstrap` fetch (first-boot provisioning). An empty value disables
 * device access — only operators (OIDC) may then download the bootstrap.
 */
export const bootstrapConfig = {
    token: env("BOOTSTRAP_TOKEN", "airalert-bootstrap"),
};

/** How a device reaches the broker — written into the bootstrap config. */
export const deviceMqtt = {
    host: env("DEVICE_MQTT_HOST", "localhost"),
    port: envInt("DEVICE_MQTT_PORT", 1883),
    useTls: envBool("DEVICE_MQTT_USE_TLS", false),
};

/** OIDC (Keycloak/FusionAuth/…) settings for validating API bearer tokens. */
export const authConfig = {
    enabled: envBool("AUTH_ENABLED", true),
    issuer: env("OIDC_ISSUER", "http://localhost:9011"),
    audience: Deno.env.get("OIDC_AUDIENCE"),
};

export const serverConfig = {
    port: envInt("PORT", 8000),
};
