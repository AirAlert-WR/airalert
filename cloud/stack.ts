/**
 * AirAlert — dev entry point (Pulumi `main`).
 *
 * Thin by design: it reads the Pulumi config into an {@link InstanceConfig} and
 * hands it to {@link composeStack}, the collection's public composition API. The
 * dev instance lives in the monorepo but consumes exactly the same API an
 * external instance would (`instances/dev` mirrors this). All wiring lives in
 * composeStack; the stack outputs are re-exported below.
 */
import * as pulumi from "@pulumi/pulumi";
import { cfg, platformFor } from "./modules/config.ts";
import { composeStack, type InstanceConfig, type SecretRefs } from "./composeStack.ts";

// Secret slots from Pulumi config secrets (`pulumi config set --secret <slot> …`).
// Unset slots stay undefined — composeStack applies the dev default on docker and
// hard-errors on aws. `instances/dev` leaves them unset entirely.
const sc = new pulumi.Config();
const secrets: SecretRefs = {
    pgPassword: sc.getSecret("pgPassword"),
    mqttServicePassword: sc.getSecret("mqttServicePassword"),
    registrationPassword: sc.getSecret("registrationPassword"),
    bootstrapToken: sc.getSecret("bootstrapToken"),
};

// Build the instance config from Pulumi config (per-module `<name>Platform`,
// else the global default).
const instance: InstanceConfig = {
    platforms: {
        default: cfg.globalPlatform,
        datastore: platformFor("datastore"),
        broker: platformFor("broker"),
        auth: platformFor("auth"),
        compute: platformFor("compute"),
        frontend: platformFor("frontend"),
    },
    secrets,
};

const outputs = composeStack(instance);

// --- Stack outputs ---
export const apiUrl = outputs.apiUrl;
export const frontendUrl = outputs.frontendUrl;
export const oidcIssuer = outputs.oidcIssuer;
export const mqttEndpoint = outputs.mqttEndpoint;
export const emqxDashboardUrl = outputs.emqxDashboardUrl;
export const authUrl = outputs.authUrl;
