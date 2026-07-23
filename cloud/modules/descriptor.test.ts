/**
 * Tests for the platform constraint validator (`deno test`).
 *
 * Runs valid and invalid platform assignments through
 * {@link validatePlatformConstraints} — using the **real** module descriptors, so
 * the compute module's declared `requiresPlatform` rules are exercised too (not
 * just the algorithm).
 */
import { assertEquals, assertThrows } from "jsr:@std/assert";
import type { Platform } from "@airalert/shared/targets.ts";
import {
    decideSecret,
    type ModuleDescriptor,
    resolvePlatform,
    secretSlot,
    validatePlatformConstraints,
} from "./descriptor.ts";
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

// --- resolvePlatform (loud) -------------------------------------------------

Deno.test("resolvePlatform: supported target is used, no warning", () => {
    const r = resolvePlatform(datastore, "aws", "docker");
    assertEquals(r.platform, "aws");
    assertEquals(r.warning, undefined);
});

Deno.test("resolvePlatform: explicit unsupported target is a hard error", () => {
    // frontend is docker-only; an explicit "aws" request must throw.
    assertThrows(
        () => resolvePlatform(frontend, "aws", "docker"),
        Error,
        "module 'frontend' cannot run on 'aws'",
    );
});

Deno.test("resolvePlatform: derived unsupported target degrades to default + warning", () => {
    // default "aws" only *derived* (no explicit frontend choice) → docker + warning.
    const r = resolvePlatform(frontend, undefined, "aws");
    assertEquals(r.platform, "docker");
    assertEquals(r.warning, "frontend: no 'aws' materialiser — using 'docker'.");
});

// --- decideSecret (platform-gated fallback) ---------------------------------

Deno.test("decideSecret: a provided reference is always used", () => {
    assertEquals(decideSecret(secretSlot("pgPassword"), true, "aws"), { source: "provided" });
    assertEquals(decideSecret(secretSlot("pgPassword"), true, "docker"), { source: "provided" });
});

Deno.test("decideSecret: unset on docker → dev default + warning", () => {
    const d = decideSecret(secretSlot("pgPassword"), false, "docker");
    assertEquals(d.source, "dev");
    if (d.source === "dev") assertEquals(d.dev, "airalert");
});

Deno.test("decideSecret: unset on aws → hard error naming slot + purpose", () => {
    assertThrows(
        () => decideSecret(secretSlot("bootstrapToken"), false, "aws"),
        Error,
        "secret slot 'bootstrapToken' (Device /config/bootstrap fetch token) is required for auth/aws",
    );
});
