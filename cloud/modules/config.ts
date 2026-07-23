/**
 * Central **deploy-side** configuration (Pulumi). Imported only by `deploy/*`
 * and `stack.ts`. Platform is chosen **per module** (`<module>Platform` config)
 * with a global default — docker runs everywhere, so it is the fallback.
 */
import * as pulumi from "@pulumi/pulumi";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";

// Image tags + kickstart are the Pulumi-free SSOT (also read by the Nix generator).
export { FUSIONAUTH_KICKSTART, IMAGES } from "./images.ts";

/**
 * Env fragment (bind points) a module's deploy contributes to the services that
 * consume it. The only shared deploy type — everything else is a plain
 * `pulumi.ComponentResource`, so there is no bespoke deploy framework.
 */
export type EnvMap = Record<string, pulumi.Input<string>>;

const c = new pulumi.Config();

/** Absolute path to the repo root (Docker build context). */
const here = dirname(fileURLToPath(import.meta.url)); // cloud/modules/
// Repo root (parent of cloud/) — the Docker build context, because shared/ lives
// outside cloud/ and the service images need it alongside cloud/.
export const repoRoot = resolve(here, "../..");

/** Global default platform (override per module below). */
export const globalPlatform = (c.get("platform") ?? DEFAULT_PLATFORM) as Platform;

/** Platform for a given module: `<module>Platform` config, else the global default. */
export function platformFor(module: string): Platform {
    return (c.get(`${module}Platform`) ?? globalPlatform) as Platform;
}

/** Stack configuration with dev-friendly defaults (override via `pulumi config set`). */
export const cfg = {
    globalPlatform,

    // PostgreSQL — the password is a secret slot (see descriptor.ts SECRET_SLOTS),
    // supplied by the instance via composeStack, not baked in here.
    pgUser: c.get("pgUser") ?? "airalert",
    pgDb: c.get("pgDb") ?? "airalert",

    // MQTT service account (the password is a secret slot).
    mqttServiceUser: c.get("mqttServiceUser") ?? "airalert-service",

    // Shared registration credential every device carries (the password is a secret slot).
    registrationUser: c.get("registrationUser") ?? "airalert-device",

    // OIDC
    authEnabled: c.getBoolean("authEnabled") ?? false,

    // Host-published ports
    apiPort: c.getNumber("apiPort") ?? 8000,
    frontendPort: c.getNumber("frontendPort") ?? 8080,
    mqttPort: c.getNumber("mqttPort") ?? 1883,
    authPort: c.getNumber("authPort") ?? 9011,
    emqxDashboardPort: c.getNumber("emqxDashboardPort") ?? 18083,

    // How a controller (outside Docker) reaches the broker.
    deviceMqttHost: c.get("deviceMqttHost") ?? "localhost",
    deviceMqttUseTls: c.getBoolean("deviceMqttUseTls") ?? false,

    // --- AWS ---
    awsRegion: c.get("awsRegion") ?? "eu-central-1",
};
