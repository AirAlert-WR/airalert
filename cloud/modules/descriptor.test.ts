/**
 * Tests for the platform constraint validator (`deno test`).
 *
 * Runs valid and invalid platform assignments through
 * {@link validatePlatformConstraints} — using the **real** module descriptors, so
 * the compute module's declared `requiresPlatform` rules are exercised too (not
 * just the algorithm).
 */
import { assertThrows } from "jsr:@std/assert";
import type { Platform } from "@airalert/shared/targets.ts";
import { type ModuleDescriptor, validatePlatformConstraints } from "./descriptor.ts";
import { descriptor as datastore } from "./datastore/module.ts";
import { descriptor as broker } from "./broker/module.ts";
import { descriptor as auth } from "./auth/module.ts";
import { descriptor as compute } from "./compute/module.ts";
import { descriptor as frontend } from "./frontend/module.ts";

const ALL: ModuleDescriptor[] = [datastore, broker, auth, compute, frontend];

/** An assignment with docker as the baseline, overridden by `overrides`. */
function chosen(overrides: Partial<Record<string, Platform>> = {}): Record<string, Platform> {
    return {
        datastore: "docker",
        broker: "docker",
        auth: "docker",
        compute: "docker",
        frontend: "docker",
        ...overrides,
    };
}

Deno.test("valid: all docker", () => {
    validatePlatformConstraints(ALL, chosen());
});

Deno.test("valid: all aws (frontend stays docker)", () => {
    validatePlatformConstraints(
        ALL,
        chosen({ datastore: "aws", broker: "aws", auth: "aws", compute: "aws" }),
    );
});

Deno.test("valid: compute docker, others aws (no rule fires)", () => {
    validatePlatformConstraints(ALL, chosen({ datastore: "aws", broker: "aws", auth: "aws" }));
});

Deno.test("invalid: compute/aws + auth/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", datastore: "aws", broker: "aws" })),
        Error,
        "compute/aws requires auth/aws",
    );
});

Deno.test("invalid: compute/aws + datastore/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", auth: "aws", broker: "aws" })),
        Error,
        "compute/aws requires datastore/aws",
    );
});

Deno.test("invalid: compute/aws + broker/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", auth: "aws", datastore: "aws" })),
        Error,
        "compute/aws requires broker/aws",
    );
});

Deno.test("order: auth is reported first when several are missing", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws" })),
        Error,
        "compute/aws requires auth/aws",
    );
});
