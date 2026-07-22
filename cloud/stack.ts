/**
 * AirAlert — central Pulumi deploy (the "compose file").
 *
 * The whole system is driven by Pulumi. This program composes the modules: for
 * each one it picks a platform (`<module>Platform` config, else the global
 * default — docker runs everywhere, so it is the fallback), runs that platform's
 * `deploy`, and threads the accumulating env + non-env exports + resource
 * dependencies from one module into the next. Every module is self-contained
 * under `modules/<name>/` (neutral contract + runtime + per-platform deploy); this
 * file is the only place that knows the composition order and the wiring.
 *
 * Idiomatic Pulumi: resources are created as a side effect of importing this main
 * program; the stack outputs are the exported bindings at the bottom.
 */
import * as pulumi from "@pulumi/pulumi";
import * as docker from "@pulumi/docker";
import type { Platform } from "@airalert/shared/targets.ts";
import { cfg, platformFor } from "./modules/config.ts";
import {
    type DeployContext,
    type DeployResult,
    type DeployTable,
    type EnvMap,
    resolveDeploy,
} from "./modules/contract.ts";
import { ENV as AUTH } from "./modules/auth/module.ts";
import { table as datastore } from "./modules/datastore/deploy/mod.ts";
import { table as broker } from "./modules/broker/deploy/mod.ts";
import { table as auth } from "./modules/auth/deploy/mod.ts";
import { table as compute } from "./modules/compute/deploy/mod.ts";
import { table as frontend } from "./modules/frontend/deploy/mod.ts";

/** Modules to compose, in dependency order (each may consume the earlier ones). */
const MODULES: { name: string; table: DeployTable }[] = [
    { name: "datastore", table: datastore },
    { name: "broker", table: broker },
    { name: "auth", table: auth },
    { name: "compute", table: compute },
    { name: "frontend", table: frontend },
];

/** The platform a module actually runs on: the requested one, or docker if it has no impl (fallback). */
function resolvedPlatform(name: string, table: DeployTable): Platform {
    const requested = platformFor(name);
    return table[requested] ? requested : "docker";
}

// A single shared docker network, created only if some module actually resolves
// to docker (docker is the fallback, so in practice it almost always does).
const usesDocker = MODULES.some((m) => resolvedPlatform(m.name, m.table) === "docker");
const network = usesDocker ? new docker.Network("airalert-net", { name: "airalert" }) : undefined;

// Compose: run each module's chosen deploy, threading env + exports + deps forward.
const results: Record<string, DeployResult> = {};
let env: EnvMap = {};
let deps: pulumi.Resource[] = [];

for (const { name, table } of MODULES) {
    const platform = resolvedPlatform(name, table);
    const ctx: DeployContext = {
        platform,
        env,
        dependsOn: deps,
        results,
        docker: network ? { networkName: network.name } : undefined,
    };
    const result = resolveDeploy(table, platform)(ctx);
    results[name] = result;
    env = { ...env, ...result.env };
    deps = [...deps, ...result.resources];
}

// --- Outputs ---
export const apiUrl = results.compute?.exports?.apiUrl;
export const frontendUrl = results.frontend?.exports?.frontendUrl;
export const oidcIssuer = results.auth?.env?.[AUTH.OIDC_ISSUER];
export const mqttEndpoint = `mqtt://localhost:${cfg.mqttPort}`;
export const emqxDashboardUrl = `http://localhost:${cfg.emqxDashboardPort}`;
export const authUrl = `http://localhost:${cfg.authPort}`;
