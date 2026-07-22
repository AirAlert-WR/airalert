//! Runtime config for the broker-facing services — reads the broker module's
//! env bind points. Cross-runtime (Deno for docker, node/Lambda for aws).
import { ENV } from "../module.ts";

function env(key: string, fallback: string): string {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    return g.Deno?.env.get(key) ?? g.process?.env?.[key] ?? fallback;
}
function envBool(key: string, fallback: boolean): boolean {
    const g = globalThis as {
        Deno?: { env: { get(k: string): string | undefined } };
        process?: { env: Record<string, string | undefined> };
    };
    const v = g.Deno?.env.get(key) ?? g.process?.env?.[key];
    if (v === undefined) return fallback;
    return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

/** MQTT service account (the ingest worker). */
export const mqttServiceConfig = {
    url: env(ENV.MQTT_URL, "mqtt://localhost:1883"),
    username: env(ENV.MQTT_USERNAME, "airalert-service"),
    password: env(ENV.MQTT_PASSWORD, "airalert-service"),
};

/**
 * Shared **registration** credential every device carries in its broker
 * bootstrap. Devices connect with it and self-announce; an operator approves by
 * assigning the device to a slot.
 */
export const registrationConfig = {
    username: env(ENV.REGISTRATION_USERNAME, "airalert-device"),
    password: env(ENV.REGISTRATION_PASSWORD, "airalert-device"),
};

/** How a device reaches the broker — written into the bootstrap config. */
export const deviceMqtt = {
    host: env(ENV.DEVICE_MQTT_HOST, "localhost"),
    port: Number(env(ENV.DEVICE_MQTT_PORT, "1883")),
    useTls: envBool(ENV.DEVICE_MQTT_USE_TLS, false),
};

/** aws retrigger: the SQS delay queue the ingest enqueues onto. */
export const retriggerConfig = {
    queueUrl: env(ENV.RETRIGGER_QUEUE_URL, ""),
};
