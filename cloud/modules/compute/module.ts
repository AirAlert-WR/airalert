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
import type { ModuleDescriptor } from "@airalert/modules/descriptor.ts";

/** Env keys the compute deploy sets and its runtime reads. */
export const ENV = {
    /** HTTP port the api listens on (docker). */
    PORT: "PORT",
} as const;

export const descriptor: ModuleDescriptor = {
    name: "compute",
    default: DEFAULT_PLATFORM,
    platforms: ["docker", "aws"] satisfies Platform[],
    provides: ["deploy", "runtime"] as const,
    // When compute runs on aws (Lambda), the modules it consumes must be aws too:
    // the gateway authorizer needs the Cognito pool ARN, the Lambda reaches RDS
    // via DATABASE_URL (not the docker container), and the retrigger uses the
    // broker's SQS delay queue. Order = the former instanceof checks; the reason
    // wording is unchanged (behaviour-preserving).
    requiresPlatform: [
        {
            module: "auth",
            when: "aws",
            requires: "aws",
            reason: "compute/aws requires auth/aws (the API Gateway authorizer needs the user-pool ARN).",
        },
        {
            module: "datastore",
            when: "aws",
            requires: "aws",
            reason:
                "compute/aws requires datastore/aws (the Lambda reaches RDS via DATABASE_URL, not the docker container).",
        },
        {
            module: "broker",
            when: "aws",
            requires: "aws",
            reason: "compute/aws requires broker/aws (the retrigger uses the broker's SQS delay queue).",
        },
    ],
};
