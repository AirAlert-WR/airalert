/**
 * Central runtime configuration for the cloud services, read from the
 * environment. Values are injected by Pulumi (Phase 3) or a local `.env`.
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

/** PostgreSQL connection. */
export const dbConfig = {
    url: env("DATABASE_URL", "postgres://airalert:airalert@localhost:5432/airalert"),
};

/** MQTT broker (EMQX) connection for services. */
export const mqttConfig = {
    url: env("MQTT_URL", "mqtt://localhost:1883"),
    username: env("MQTT_USERNAME", "airalert-service"),
    password: env("MQTT_PASSWORD", "airalert-service"),
};

/** Object storage (MinIO / any S3-compatible) for device config archives. */
export const storageConfig = {
    endpoint: env("S3_ENDPOINT", "http://localhost:9000"),
    /** Publicly reachable base URL for building config download links. */
    publicEndpoint: env("S3_PUBLIC_ENDPOINT", env("S3_ENDPOINT", "http://localhost:9000")),
    region: env("S3_REGION", "us-east-1"),
    bucket: env("S3_BUCKET", "airalertcconfigbucket"),
    accessKeyId: env("S3_ACCESS_KEY_ID", "airalert"),
    secretAccessKey: env("S3_SECRET_ACCESS_KEY", "airalert"),
    forcePathStyle: envBool("S3_FORCE_PATH_STYLE", true),
};

/**
 * MQTT connection parameters handed to the *device* in its generated config.
 * These describe how a controller reaches the broker (may differ from the
 * service-internal `mqttConfig.url`, e.g. a public hostname).
 */
export const deviceMqttConfig = {
    host: env("DEVICE_MQTT_HOST", "localhost"),
    port: envInt("DEVICE_MQTT_PORT", 1883),
    useTls: envBool("DEVICE_MQTT_USE_TLS", false),
};

/** OIDC (Keycloak) settings for validating API bearer tokens. */
export const authConfig = {
    /** When false, the API skips token validation (local dev only). */
    enabled: envBool("AUTH_ENABLED", true),
    issuer: env("OIDC_ISSUER", "http://localhost:8080/realms/airalert"),
    audience: Deno.env.get("OIDC_AUDIENCE"),
};

/** HTTP server. */
export const serverConfig = {
    port: envInt("PORT", 8000),
};
