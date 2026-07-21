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

export const mqttConfig = {
    url: env("MQTT_URL", "mqtt://localhost:1883"),
    username: env("MQTT_USERNAME", "airalert-service"),
    password: env("MQTT_PASSWORD", "airalert-service"),
};

export const storageConfig = {
    endpoint: env("S3_ENDPOINT", "http://localhost:9000"),
    publicEndpoint: env("S3_PUBLIC_ENDPOINT", env("S3_ENDPOINT", "http://localhost:9000")),
    region: env("S3_REGION", "us-east-1"),
    bucket: env("S3_BUCKET", "airalertcconfigbucket"),
    accessKeyId: env("S3_ACCESS_KEY_ID", "airalert"),
    secretAccessKey: env("S3_SECRET_ACCESS_KEY", "airalert"),
    forcePathStyle: envBool("S3_FORCE_PATH_STYLE", true),
};

export const deviceMqtt = {
    host: env("DEVICE_MQTT_HOST", "localhost"),
    port: envInt("DEVICE_MQTT_PORT", 1883),
    useTls: envBool("DEVICE_MQTT_USE_TLS", false),
};

export const authConfig = {
    enabled: envBool("AUTH_ENABLED", true),
    issuer: env("OIDC_ISSUER", "http://localhost:9011"),
    audience: Deno.env.get("OIDC_AUDIENCE"),
};

export const serverConfig = {
    port: envInt("PORT", 8000),
};
