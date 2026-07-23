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
