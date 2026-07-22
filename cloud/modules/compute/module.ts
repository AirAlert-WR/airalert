/**
 * compute module — neutral contract.
 *
 * Runs the two services that turn the shared @airalert/core handlers into a
 * deployment: the **api** (HTTP) and the **ingest** worker (MQTT/IoT). docker
 * runs them as Deno containers; aws runs them as Lambda behind API Gateway + IoT
 * rules. This module consumes every other module's env (datastore, broker, auth)
 * and adds only its own server settings.
 */
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";

/** Env keys the compute deploy sets and its runtime reads. */
export const ENV = {
    /** HTTP port the api listens on (docker). */
    PORT: "PORT",
} as const;

export const descriptor = {
    name: "compute",
    default: DEFAULT_PLATFORM,
    platforms: ["docker", "aws"] satisfies Platform[],
    provides: ["deploy", "runtime"] as const,
};
