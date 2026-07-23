/**
 * frontend module — neutral contract.
 *
 * The SolidJS + Vite web dashboard (`runtime/`). Unlike the other modules its
 * "runtime" is a browser SPA, so its bind points are **build-time** `VITE_*`
 * variables baked in when the image is built (Vite has no server-side env). The
 * docker deploy builds the SPA and serves the static bundle behind nginx.
 *
 * aws hosting (S3 + CloudFront) is not implemented yet — docker is the default
 * and, per the platform rules, the fallback everywhere.
 */
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";
import type { ModuleDescriptor } from "@airalert/modules/descriptor.ts";

/** Build-time (Vite) env keys the frontend deploy sets. */
export const ENV = {
    /** Base URL of the api the SPA calls. */
    VITE_API_URL: "VITE_API_URL",
    /** OIDC issuer (empty disables login). */
    VITE_OIDC_ISSUER: "VITE_OIDC_ISSUER",
    /** OIDC public client id. */
    VITE_OIDC_CLIENT_ID: "VITE_OIDC_CLIENT_ID",
    /** OIDC redirect URI. */
    VITE_OIDC_REDIRECT: "VITE_OIDC_REDIRECT",
} as const;

export const descriptor: ModuleDescriptor = {
    name: "frontend",
    default: DEFAULT_PLATFORM,
    platforms: ["docker"] satisfies Platform[],
    provides: ["deploy", "runtime"] as const,
};
