/**
 * compute · docker deploy — the api + ingest Deno services (ComponentResource).
 *
 * Builds the two images from the repo root and runs them on the shared network,
 * each fed the fully-composed env (`args.env`, merged by stack.ts from datastore,
 * broker and auth) plus compute's own PORT. Exposes the api URL. `stack.ts`
 * passes the upstream components as `dependsOn`.
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { resolve } from "node:path";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";

export interface DockerComputeArgs {
    network: pulumi.Input<string>;
    /** The fully-composed service env (datastore + broker + auth bind points). */
    env: EnvMap;
    /** Host-published api port (the instance owns it). */
    apiPort: number;
    /** Absolute repo root — the Docker build context. */
    repoRoot: string;
}

/** Convert an EnvMap into docker's `KEY=VALUE` env string list. */
function toEnvList(env: EnvMap): pulumi.Input<string>[] {
    return Object.entries(env).map(([k, v]) => pulumi.interpolate`${k}=${v}`);
}

export class DockerCompute extends pulumi.ComponentResource {
    /** Base URL of the deployed api. */
    readonly apiUrl: pulumi.Input<string>;

    constructor(name: string, args: DockerComputeArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:compute:Containers", name, {}, opts);

        const runtime = "cloud/modules/compute/runtime/docker";
        const build = (svc: string, dockerfile: string) =>
            new docker.Image(`${svc}-image`, {
                imageName: `airalert/${svc}:latest`,
                skipPush: true,
                build: {
                    context: args.repoRoot,
                    dockerfile: resolve(args.repoRoot, dockerfile),
                    platform: "linux/amd64",
                },
            }, { parent: this });

        const apiImage = build("api", `${runtime}/Dockerfile.api`);
        const ingestImage = build("ingest", `${runtime}/Dockerfile.ingest`);

        // Both services get the full composed env; PORT is compute's own.
        const env: EnvMap = { ...args.env, [ENV.PORT]: "8000" };

        new docker.Container("api", {
            name: "airalert-api",
            image: apiImage.imageName,
            restart: "unless-stopped",
            envs: toEnvList(env),
            networksAdvanced: [{ name: args.network, aliases: ["api"] }],
            ports: [{ internal: 8000, external: args.apiPort }],
        }, { parent: this });

        new docker.Container("ingest", {
            name: "airalert-ingest",
            image: ingestImage.imageName,
            restart: "unless-stopped",
            envs: toEnvList(env),
            networksAdvanced: [{ name: args.network, aliases: ["ingest"] }],
        }, { parent: this });

        this.apiUrl = `http://localhost:${args.apiPort}`;
        this.registerOutputs({ apiUrl: this.apiUrl });
    }
}
