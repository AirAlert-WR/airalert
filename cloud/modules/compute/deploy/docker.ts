/**
 * compute · docker deploy — the api + ingest Deno services.
 *
 * Builds the two images from the repo root and runs them on the shared network,
 * each fed the fully-composed env (`ctx.env` accumulated from datastore, broker
 * and auth) plus compute's own PORT. Compute is terminal: it produces no new env
 * bind points, only the api URL (via `exports`).
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { resolve } from "node:path";
import { cfg, repoRoot } from "../../config.ts";
import type { Deploy, DeployResult, EnvMap } from "../../contract.ts";
import { ENV } from "../module.ts";

/** Convert an EnvMap into docker's `KEY=VALUE` env string list. */
function toEnvList(env: EnvMap): pulumi.Input<string>[] {
    return Object.entries(env).map(([k, v]) => pulumi.interpolate`${k}=${v}`);
}

export const deploy: Deploy = (ctx): DeployResult => {
    const runtime = "cloud/modules/compute/runtime/docker";
    const build = (svc: string, dockerfile: string) =>
        new docker.Image(`${svc}-image`, {
            imageName: `airalert/${svc}:latest`,
            skipPush: true,
            build: {
                context: repoRoot,
                dockerfile: resolve(repoRoot, dockerfile),
                platform: "linux/amd64",
            },
        });

    const apiImage = build("api", `${runtime}/Dockerfile.api`);
    const ingestImage = build("ingest", `${runtime}/Dockerfile.ingest`);

    // Both services get the full composed env; PORT is compute's own.
    const env: EnvMap = { ...ctx.env, [ENV.PORT]: "8000" };

    const api = new docker.Container("api", {
        name: "airalert-api",
        image: apiImage.imageName,
        restart: "unless-stopped",
        envs: toEnvList(env),
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["api"] }],
        ports: [{ internal: 8000, external: cfg.apiPort }],
    }, { dependsOn: ctx.dependsOn });

    const ingest = new docker.Container("ingest", {
        name: "airalert-ingest",
        image: ingestImage.imageName,
        restart: "unless-stopped",
        envs: toEnvList(env),
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["ingest"] }],
    }, { dependsOn: ctx.dependsOn });

    return {
        env: {},
        exports: { apiUrl: `http://localhost:${cfg.apiPort}` },
        resources: [api, ingest],
    };
};
