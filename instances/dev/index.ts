/**
 * AirAlert — dev instance.
 *
 * A standalone Pulumi project that consumes the collection through its public
 * API only: `composeStack` from `@airalert/cloud`. It imports no module
 * internals and no relative path into `cloud/` — the instance owns its topology
 * (which platform each module runs on) and hands that to the collection, which
 * owns the wiring. An external instance in its own repo looks exactly like this
 * file, the only difference being that it pulls `@airalert/cloud` as a git
 * dependency instead of a workspace sibling (see README).
 */
import { composeStack, type InstanceConfig } from "@airalert/cloud";

// The dev topology: everything on docker (each module's default). Per-module
// platforms are the instance's decision — flip one to "aws" here and the
// collection validates the cross-module constraints before constructing a thing.
const instance: InstanceConfig = {
    platforms: {
        default: "docker",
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
