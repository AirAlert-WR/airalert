/**
 * Module descriptor — the neutral contract every `module.ts` exports, plus the
 * generic validator for hard cross-module platform couplings.
 *
 * Coupling rules live **declaratively on the module** (`requiresPlatform`) rather
 * than as imperative `instanceof` checks in the composition. No framework import —
 * only the platform vocabulary from `shared`.
 */
import type { Platform } from "@airalert/shared/targets.ts";

/**
 * A hard coupling: when the owning module runs on `when`, module `module` must
 * run on `requires` — otherwise composition fails with `reason`.
 */
export interface PlatformRequirement {
    module: string;
    when: Platform;
    requires: Platform;
    reason: string;
}

/** A module's contract towards the collection. */
export interface ModuleDescriptor {
    name: string;
    platforms: Platform[];
    default: Platform;
    provides: readonly string[];
    /** Declarative cross-module platform rules (see {@link PlatformRequirement}). */
    requiresPlatform?: PlatformRequirement[];
}

/**
 * Check all `requiresPlatform` rules against the chosen platform assignment and
 * throw the rule's `reason` as soon as one is violated — **before** any resource
 * is constructed. Replaces the former `instanceof` checks; the failing
 * combinations and the reason wording are unchanged.
 */
export function validatePlatformConstraints(
    descriptors: readonly ModuleDescriptor[],
    chosen: Readonly<Record<string, Platform>>,
): void {
    for (const descriptor of descriptors) {
        for (const rule of descriptor.requiresPlatform ?? []) {
            if (chosen[descriptor.name] === rule.when && chosen[rule.module] !== rule.requires) {
                throw new Error(rule.reason);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Platform resolution (pure) — the loud version of "which platform does this
// module run on". An *explicit* per-module request the module can't satisfy is
// an error; a target merely *derived* from the instance default degrades to the
// module default with a warning (preserving `default: "aws"` for a docker-only
// module without ever overriding an explicit decision).
// ---------------------------------------------------------------------------

/** Result of resolving a module's platform: the chosen one, plus an optional warning to surface. */
export interface PlatformResolution {
    platform: Platform;
    warning?: string;
}

/**
 * Resolve a module's platform. `explicit` is the instance's per-module choice
 * (undefined when it only inherited `fallback`, the instance default).
 * - Requested target offered → use it.
 * - Explicit target not offered → throw (names module, request, supported set).
 * - Derived target not offered → module default + a warning.
 */
export function resolvePlatform(
    d: ModuleDescriptor,
    explicit: Platform | undefined,
    fallback: Platform,
): PlatformResolution {
    const requested = explicit ?? fallback;
    if (d.platforms.includes(requested)) return { platform: requested };
    if (explicit !== undefined) {
        throw new Error(
            `module '${d.name}' cannot run on '${explicit}': supported targets are ${d.platforms.join(", ")}.`,
        );
    }
    return {
        platform: d.default,
        warning: `${d.name}: no '${requested}' materialiser — using '${d.default}'.`,
    };
}

// ---------------------------------------------------------------------------
// Secret slots (G2/G4) — the single catalogue of the instance-supplied secrets,
// used by BOTH the Pulumi path (composeStack) and the Podman/Nix path (podman.ts
// derives its env-level sample from these dev defaults). Values here are only the
// public dev placeholders; a real instance supplies references.
// ---------------------------------------------------------------------------

/** The instance-supplied secret keys (also the shape of `SecretRefs`). */
export type SecretKey = "pgPassword" | "mqttServicePassword" | "registrationPassword" | "bootstrapToken";

/** A secret slot: what it is, its dev default, and the module whose platform gates the fallback rule. */
export interface SecretSlot {
    key: SecretKey;
    purpose: string;
    /** Public dev-only default (same as the former config.ts values). Never a deploy artifact. */
    dev: string;
    /** The module whose chosen platform decides docker-fallback vs aws-hard-error. */
    gate: string;
}

export const SECRET_SLOTS: readonly SecretSlot[] = [
    { key: "pgPassword", purpose: "Postgres password (datastore + FusionAuth DB + EMQX auth)", dev: "airalert", gate: "datastore" },
    { key: "mqttServicePassword", purpose: "MQTT service-account password (ingest worker)", dev: "airalert-service-secret", gate: "broker" },
    { key: "registrationPassword", purpose: "Shared device registration password", dev: "airalert-device-secret", gate: "broker" },
    { key: "bootstrapToken", purpose: "Device /config/bootstrap fetch token", dev: "airalert-bootstrap", gate: "auth" },
];

/** Look up a slot by key (throws on an unknown key — a programming error). */
export function secretSlot(key: SecretKey): SecretSlot {
    const slot = SECRET_SLOTS.find((s) => s.key === key);
    if (!slot) throw new Error(`unknown secret slot: ${key}`);
    return slot;
}

/** Decision for one secret: use the instance's reference, or the dev default (with a warning). */
export type SecretDecision =
    | { source: "provided" }
    | { source: "dev"; dev: string; warning: string };

/**
 * Decide where a secret's value comes from (pure — no Pulumi). A provided
 * reference always wins. Unset on an `aws`-gated path is a hard error (never bake
 * a dev default into production, G4); unset on docker degrades to the dev default
 * with a warning.
 */
export function decideSecret(slot: SecretSlot, provided: boolean, gatePlatform: Platform): SecretDecision {
    if (provided) return { source: "provided" };
    if (gatePlatform === "aws") {
        throw new Error(
            `secret slot '${slot.key}' (${slot.purpose}) is required for ${slot.gate}/aws — ` +
                `refusing to bake a dev default into a production path (G4). ` +
                `Provide it via 'pulumi config set --secret ${slot.key} …' or instance.secrets.`,
        );
    }
    return {
        source: "dev",
        dev: slot.dev,
        warning: `secret slot '${slot.key}' unset — using the dev default (docker/dev only, never production).`,
    };
}
