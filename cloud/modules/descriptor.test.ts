/**
 * Tests für den Plattform-Constraint-Validator (`deno test`).
 *
 * Fährt gültige und ungültige Plattformbelegungen gegen
 * {@link validatePlatformConstraints} — mit den **echten** Modul-Deskriptoren,
 * damit auch die deklarierten `requiresPlatform`-Regeln des compute-Moduls
 * mitgeprüft werden (nicht nur der Algorithmus).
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

/** Belegung mit docker als Basis, überschrieben durch `overrides`. */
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

Deno.test("gültig: alles docker", () => {
    validatePlatformConstraints(ALL, chosen());
});

Deno.test("gültig: alles aws (frontend bleibt docker)", () => {
    validatePlatformConstraints(
        ALL,
        chosen({ datastore: "aws", broker: "aws", auth: "aws", compute: "aws" }),
    );
});

Deno.test("gültig: compute docker, andere aws (keine Regel feuert)", () => {
    validatePlatformConstraints(ALL, chosen({ datastore: "aws", broker: "aws", auth: "aws" }));
});

Deno.test("ungültig: compute/aws + auth/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", datastore: "aws", broker: "aws" })),
        Error,
        "compute/aws requires auth/aws",
    );
});

Deno.test("ungültig: compute/aws + datastore/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", auth: "aws", broker: "aws" })),
        Error,
        "compute/aws requires datastore/aws",
    );
});

Deno.test("ungültig: compute/aws + broker/docker", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws", auth: "aws", datastore: "aws" })),
        Error,
        "compute/aws requires broker/aws",
    );
});

Deno.test("Reihenfolge: auth wird zuerst gemeldet, wenn mehrere fehlen", () => {
    assertThrows(
        () => validatePlatformConstraints(ALL, chosen({ compute: "aws" })),
        Error,
        "compute/aws requires auth/aws",
    );
});
