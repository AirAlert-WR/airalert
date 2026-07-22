/**
 * Neutral name registry — **names are data, not code.**
 *
 * These identifiers are shared across the whole system: Pulumi *gates* which are
 * active (stack config) and exports the active set; the frontend lists them; the
 * Rust controller build (`xtask`) validates against them. This file has **zero
 * dependencies** (no Pulumi, no runtime) so every side can import it without
 * inheriting a framework — the controller must never transitively pull Pulumi.
 */

/** Deployment platforms a module can target. */
export const PLATFORMS = ["docker", "aws", "azure"] as const;
export type Platform = typeof PLATFORMS[number];

/** Docker/Podman runs everywhere (incl. cloud VMs), so it is the default. */
export const DEFAULT_PLATFORM: Platform = "docker";

/** Hardware targets the controller workspace builds. */
export const CONTROLLER_TARGETS = ["rpi", "esp32"] as const;
export type ControllerTarget = typeof CONTROLLER_TARGETS[number];
