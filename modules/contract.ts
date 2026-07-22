/**
 * Deploy-side module contract (Pulumi). Imported **only** by `<module>/deploy/*`
 * and the central `stack.ts` — never by a module's neutral `module.ts` or by any
 * runtime code, so the Deno services and the controller never inherit Pulumi.
 *
 * A module's `deploy/<platform>.ts` is a `Deploy`: given the wiring context it
 * provisions that platform's native resources and returns an env fragment (the
 * bind points) plus the resources dependents must wait on. `stack.ts` composes
 * them like a compose file — picks a platform per module, threads env through.
 */
import type * as pulumi from "@pulumi/pulumi";
import type { Platform } from "@airalert/shared/targets.ts";

export type EnvMap = Record<string, pulumi.Input<string>>;

/** What a module's deploy hands to runtime + dependents. */
export interface DeployResult {
    /** Env fragment (bind points) injected into the services that consume this module. */
    env: EnvMap;
    /** Resources dependents should `dependsOn`. */
    resources: pulumi.Resource[];
    /**
     * Non-env bind points for module-to-module wiring that env strings can't
     * express — e.g. a datastore's table ARNs for a compute IAM policy. A
     * consumer reads them by name off `ctx.results[<module>].exports`. Free of
     * platform meaning: whatever a producer puts here, a knowing consumer reads.
     */
    exports?: Record<string, pulumi.Input<string>>;
}

/** Wiring context handed to each deploy: chosen platform + upstream env + deps. */
export interface DeployContext {
    platform: Platform;
    /** Accumulated env from already-deployed modules (bind points to consume). */
    env: EnvMap;
    dependsOn: pulumi.Resource[];
    /** Results of already-deployed modules, by name — for non-env cross-wiring (ARNs, …). */
    results: Record<string, DeployResult>;
    /** docker-platform extras (the shared network every container joins). */
    docker?: { networkName: pulumi.Input<string> };
}

/** A platform implementation of a module's deploy. */
export type Deploy<R extends DeployResult = DeployResult> = (ctx: DeployContext) => R;

/** The per-platform deploy table a module exposes (docker is the default/fallback). */
export type DeployTable<R extends DeployResult = DeployResult> = {
    docker: Deploy<R>;
} & Partial<Record<Platform, Deploy<R>>>;

/**
 * Resolve the deploy for the chosen platform, falling back to docker when a
 * platform-specific branch is not implemented (docker runs everywhere).
 */
export function resolveDeploy<R extends DeployResult>(
    table: DeployTable<R>,
    platform: Platform,
): Deploy<R> {
    return table[platform] ?? table.docker;
}
