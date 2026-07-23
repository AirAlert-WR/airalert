/**
 * broker module — neutral contract.
 *
 * The MQTT broker devices publish to. docker uses **EMQX** with
 * PostgreSQL-backed password auth; aws uses **IoT Core** with X.509 certs. Its
 * runtime side owns the credential hashing scheme (dictated by the broker's auth
 * config), the device **bootstrap** builder (how a device reaches the broker),
 * and the **retrigger** (scheduling a "take a measurement" task to a device —
 * docker: an in-process timer + MQTT publish; aws: an SQS delay queue whose
 * message ends in an IoT Core publish). The credential *storage* port lives in
 * the datastore module (it is a store).
 */
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";
import type { ModuleDescriptor } from "@airalert/modules/descriptor.ts";

/** Env keys the broker deploy sets and the compute runtime reads (bind points). */
export const ENV = {
    // docker (EMQX) — the ingest worker's service account.
    MQTT_URL: "MQTT_URL",
    MQTT_USERNAME: "MQTT_USERNAME",
    MQTT_PASSWORD: "MQTT_PASSWORD",
    // Shared registration credential every device carries (self-registration model).
    REGISTRATION_USERNAME: "REGISTRATION_USERNAME",
    REGISTRATION_PASSWORD: "REGISTRATION_PASSWORD",
    // How a device reaches the broker — served in the bootstrap config.toml.
    DEVICE_MQTT_HOST: "DEVICE_MQTT_HOST",
    DEVICE_MQTT_PORT: "DEVICE_MQTT_PORT",
    DEVICE_MQTT_USE_TLS: "DEVICE_MQTT_USE_TLS",
    // aws (IoT Core).
    IOT_THING_TYPE: "IOT_THING_TYPE",
    IOT_POLICY_NAME: "IOT_POLICY_NAME",
    // aws — the SQS delay queue the compute ingest enqueues retriggers onto.
    RETRIGGER_QUEUE_URL: "RETRIGGER_QUEUE_URL",
} as const;

export const descriptor: ModuleDescriptor = {
    name: "broker",
    default: DEFAULT_PLATFORM,
    platforms: ["docker", "aws"] satisfies Platform[],
    provides: ["deploy", "runtime"] as const,
};
