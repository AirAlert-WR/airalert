import * as pulumi from "@pulumi/pulumi";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const c = new pulumi.Config();

/** Absolute path to the repo root (used as the Docker build context). */
const here = dirname(fileURLToPath(import.meta.url)); // infra/
export const repoRoot = resolve(here, "..");

/** Which deployment target's native components to use. */
export type PlatformName = "docker" | "aws" | "azure";
export const platform = (c.get("platform") ?? "docker") as PlatformName;

/** Stack configuration with dev-friendly defaults (override via `pulumi config set`). */
export const cfg = {
    platform,

    // PostgreSQL
    pgUser: c.get("pgUser") ?? "airalert",
    pgPassword: c.get("pgPassword") ?? "airalert",
    pgDb: c.get("pgDb") ?? "airalert",

    // MinIO / S3
    minioUser: c.get("minioUser") ?? "airalert",
    minioPassword: c.get("minioPassword") ?? "airalert123",
    bucket: c.get("bucket") ?? "airalertcconfigbucket",

    // MQTT service account (broker credentials for the ingest worker)
    mqttServiceUser: c.get("mqttServiceUser") ?? "airalert-service",
    mqttServicePassword: c.get("mqttServicePassword") ?? "airalert-service-secret",

    // Shared registration credential every device carries (self-registration model)
    registrationUser: c.get("registrationUser") ?? "airalert-device",
    registrationPassword: c.get("registrationPassword") ?? "airalert-device-secret",

    // Shared device bootstrap token: gates the device-facing /config/bootstrap
    // fetch (first-boot provisioning). Baked into the image's provision.env.
    bootstrapToken: c.get("bootstrapToken") ?? "airalert-bootstrap",

    // OIDC
    authEnabled: c.getBoolean("authEnabled") ?? false,

    // Host-published ports
    apiPort: c.getNumber("apiPort") ?? 8000,
    mqttPort: c.getNumber("mqttPort") ?? 1883,
    minioPort: c.getNumber("minioPort") ?? 9000,
    minioConsolePort: c.getNumber("minioConsolePort") ?? 9001,
    authPort: c.getNumber("authPort") ?? 9011,
    emqxDashboardPort: c.getNumber("emqxDashboardPort") ?? 18083,

    // How a controller (outside Docker) reaches the broker; written into device configs.
    deviceMqttHost: c.get("deviceMqttHost") ?? "localhost",
    deviceMqttUseTls: c.getBoolean("deviceMqttUseTls") ?? false,

    // Public base URL used to build device config download links.
    s3PublicEndpoint: c.get("s3PublicEndpoint") ?? "http://localhost:9000",

    // --- AWS platform ---
    awsRegion: c.get("awsRegion") ?? "eu-central-1",
};
