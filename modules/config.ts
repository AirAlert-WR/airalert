/**
 * Central **deploy-side** configuration (Pulumi). Imported only by `deploy/*`
 * and `stack.ts`. Platform is chosen **per module** (`<module>Platform` config)
 * with a global default — docker runs everywhere, so it is the fallback.
 */
import * as pulumi from "@pulumi/pulumi";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";

const c = new pulumi.Config();

/** Absolute path to the repo root (Docker build context). */
const here = dirname(fileURLToPath(import.meta.url)); // modules/
export const repoRoot = resolve(here, "..");

/** Global default platform (override per module below). */
export const globalPlatform = (c.get("platform") ?? DEFAULT_PLATFORM) as Platform;

/** Platform for a given module: `<module>Platform` config, else the global default. */
export function platformFor(module: string): Platform {
    return (c.get(`${module}Platform`) ?? globalPlatform) as Platform;
}

/** Container image tags — single source of truth (both deploy and the NixOS stack). */
export const IMAGES = {
    postgres: "postgres:16-alpine",
    emqx: "emqx/emqx:5.8",
    fusionauth: "fusionauth/fusionauth-app:1.53.1",
    minio: "minio/minio:latest",
    api: "airalert/api:latest",
    ingest: "airalert/ingest:latest",
} as const;

/** FusionAuth kickstart provisioning — shared by the auth deploy + the Nix generator. */
export const FUSIONAUTH_KICKSTART = {
    adminEmail: "admin@airalert.local",
    adminPassword: "admin",
    apiKey: "airalert-bootstrap-key-change-me",
    applicationId: "e9fdb985-9173-4e01-9d73-ac2d60d1dc8e",
    redirectUris: ["http://localhost:5173/*", "http://localhost:8000/*"],
    originUris: ["http://localhost:5173", "http://localhost:8000"],
    logoutUrl: "http://localhost:5173",
};

/** Stack configuration with dev-friendly defaults (override via `pulumi config set`). */
export const cfg = {
    globalPlatform,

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

    // Shared device bootstrap token: gates the device-facing /config/bootstrap fetch.
    bootstrapToken: c.get("bootstrapToken") ?? "airalert-bootstrap",

    // OIDC
    authEnabled: c.getBoolean("authEnabled") ?? false,

    // Host-published ports
    apiPort: c.getNumber("apiPort") ?? 8000,
    frontendPort: c.getNumber("frontendPort") ?? 8080,
    mqttPort: c.getNumber("mqttPort") ?? 1883,
    minioPort: c.getNumber("minioPort") ?? 9000,
    minioConsolePort: c.getNumber("minioConsolePort") ?? 9001,
    authPort: c.getNumber("authPort") ?? 9011,
    emqxDashboardPort: c.getNumber("emqxDashboardPort") ?? 18083,

    // How a controller (outside Docker) reaches the broker.
    deviceMqttHost: c.get("deviceMqttHost") ?? "localhost",
    deviceMqttUseTls: c.getBoolean("deviceMqttUseTls") ?? false,

    // --- AWS ---
    awsRegion: c.get("awsRegion") ?? "eu-central-1",
};
