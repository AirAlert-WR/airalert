import * as pulumi from "@pulumi/pulumi";
import { cfg } from "./config.ts";
import type { Platform } from "./interfaces.ts";
import { DockerPlatform } from "./platforms/docker/index.ts";
import { AwsPlatform } from "./platforms/aws/index.ts";

/**
 * AirAlert — central Pulumi deploy. Selects a platform, composes its
 * native components, and wires their environment fragments into the services.
 */

function selectPlatform(): Platform {
    switch (cfg.platform) {
        case "docker":
            return new DockerPlatform();
        case "aws":
            return new AwsPlatform();
        case "azure":
            throw new Error("The 'azure' platform target is not implemented yet.");
        default:
            throw new Error(`Unknown platform '${cfg.platform}' (expected: docker | aws | azure).`);
    }
}

const platform = selectPlatform();

const datastore = platform.datastore();
const objectStore = platform.objectStore();
const broker = platform.broker(datastore.resources);
const auth = platform.auth(datastore.resources);

// API needs the datastore, object store, auth issuer, and (for device
// provisioning) the broker's config + device endpoint.
const apiEnv = {
    ...datastore.env,
    ...objectStore.env,
    ...auth.env,
    ...broker.env,
    DEVICE_MQTT_HOST: broker.device.host,
    DEVICE_MQTT_PORT: pulumi.interpolate`${broker.device.port}`,
    DEVICE_MQTT_USE_TLS: String(broker.device.useTls),
    AUTH_ENABLED: String(cfg.authEnabled),
    // Shared device bootstrap token for the device-facing /config/bootstrap fetch.
    BOOTSTRAP_TOKEN: cfg.bootstrapToken,
    PORT: "8000",
};

// Ingest needs the datastore and the broker (service credentials).
const ingestEnv = {
    ...datastore.env,
    ...broker.env,
};

const compute = platform.compute({
    apiEnv,
    ingestEnv,
    dependsOn: [
        ...datastore.resources,
        ...objectStore.resources,
        ...broker.resources,
        ...auth.resources,
    ],
});

// --- Outputs ---
export const apiUrl = compute.apiUrl;
export const authIssuer = auth.issuer;
export const authUrl = `http://localhost:${cfg.authPort}`;
export const minioConsoleUrl = `http://localhost:${cfg.minioConsolePort}`;
export const emqxDashboardUrl = `http://localhost:${cfg.emqxDashboardPort}`;
export const mqttEndpoint = `mqtt://localhost:${cfg.mqttPort}`;
