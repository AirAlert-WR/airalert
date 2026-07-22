/**
 * Container image tags + FusionAuth provisioning — the **Pulumi-free** single
 * source of truth shared by three views of the same stack:
 *   - the deploy config (`modules/config.ts`, Pulumi) re-exports these,
 *   - each module's docker deploy pins its image from here,
 *   - the NixOS/Podman descriptor (`modules/podman.ts`) + the Nix generator
 *     read them standalone (no Pulumi runtime).
 *
 * Keep this file free of any framework import so the generator can evaluate it.
 */

/** Container image tags — the single source of truth for every platform view. */
export const IMAGES = {
    postgres: "postgres:16-alpine",
    emqx: "emqx/emqx:5.8",
    fusionauth: "fusionauth/fusionauth-app:1.53.1",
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
