/**
 * AirAlert — dev entry point (Pulumi `main`).
 *
 * Thin by design: it reads the Pulumi config into an {@link InstanceConfig} and
 * hands it to {@link composeStack}, the collection's public composition API. The
 * dev instance lives in the monorepo but consumes exactly the same API an
 * external instance would (`instances/dev` mirrors this). All wiring lives in
 * composeStack; the stack outputs are re-exported below.
 */
import { cfg, platformFor } from "./modules/config.ts";
import { composeStack, type InstanceConfig } from "./composeStack.ts";

// Build the instance config from Pulumi config (per-module `<name>Platform`,
// else the global default) — unchanged behaviour versus the previous program.
const instance: InstanceConfig = {
    platforms: {
        default: cfg.globalPlatform,
        datastore: platformFor("datastore"),
        broker: platformFor("broker"),
        auth: platformFor("auth"),
        compute: platformFor("compute"),
        frontend: platformFor("frontend"),
    },
};

const outputs = composeStack(instance);

// --- Stack outputs ---
export const apiUrl = outputs.apiUrl;
export const frontendUrl = outputs.frontendUrl;
export const oidcIssuer = outputs.oidcIssuer;
export const mqttEndpoint = outputs.mqttEndpoint;
export const emqxDashboardUrl = outputs.emqxDashboardUrl;
export const authUrl = outputs.authUrl;
