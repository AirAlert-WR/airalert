/**
 * auth module — neutral contract.
 *
 * The OIDC identity provider. docker runs **FusionAuth** (self-hosted, on the
 * shared Postgres); aws uses **Cognito**. Its runtime side is the provider-neutral
 * bearer-token middleware the api enforces — OIDC discovery makes it work against
 * any issuer. The gate flags (enabled, audience, device bootstrap token) are the
 * middleware's inputs, so they are auth's bind points too.
 */
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";
import type { ModuleDescriptor } from "@airalert/modules/descriptor.ts";

/** Env keys the auth deploy sets and the compute runtime (middleware) reads. */
export const ENV = {
    /** Authoritative OIDC issuer (discovery base). */
    OIDC_ISSUER: "OIDC_ISSUER",
    /** Optional expected token audience. */
    OIDC_AUDIENCE: "OIDC_AUDIENCE",
    /** Whether bearer auth is enforced on the API. */
    AUTH_ENABLED: "AUTH_ENABLED",
    /** Shared device bootstrap token gating the device-facing /config/bootstrap fetch. */
    BOOTSTRAP_TOKEN: "BOOTSTRAP_TOKEN",
} as const;

export const descriptor: ModuleDescriptor = {
    name: "auth",
    default: DEFAULT_PLATFORM,
    platforms: ["docker", "aws"] satisfies Platform[],
    provides: ["deploy", "runtime"] as const,
};
