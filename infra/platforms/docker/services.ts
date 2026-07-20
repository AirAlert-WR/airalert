import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { resolve } from "node:path";
import { cfg, repoRoot } from "../../config.ts";
import type { ComputeResult, EnvMap, ServiceWiring } from "../../interfaces.ts";

/** Convert an EnvMap into docker's `KEY=VALUE` env string list. */
function toEnvList(env: EnvMap): pulumi.Input<string>[] {
    return Object.entries(env).map(([k, v]) => pulumi.interpolate`${k}=${v}`);
}

function buildImage(name: string, dockerfile: string): docker.Image {
    return new docker.Image(`${name}-image`, {
        imageName: `airalert/${name}:latest`,
        skipPush: true,
        build: {
            context: repoRoot,
            dockerfile: resolve(repoRoot, dockerfile),
            platform: "linux/amd64",
        },
    });
}

/** Run the api + ingest Deno services as containers. */
export function createServices(network: docker.Network, wiring: ServiceWiring): ComputeResult {
    const apiImage = buildImage("api", "cloud/services/api/Dockerfile");
    const ingestImage = buildImage("ingest", "cloud/services/ingest/Dockerfile");

    const api = new docker.Container("api", {
        name: "airalert-api",
        image: apiImage.imageName,
        restart: "unless-stopped",
        envs: toEnvList(wiring.apiEnv),
        networksAdvanced: [{ name: network.name, aliases: ["api"] }],
        ports: [{ internal: 8000, external: cfg.apiPort }],
    }, { dependsOn: wiring.dependsOn });

    const ingest = new docker.Container("ingest", {
        name: "airalert-ingest",
        image: ingestImage.imageName,
        restart: "unless-stopped",
        envs: toEnvList(wiring.ingestEnv),
        networksAdvanced: [{ name: network.name, aliases: ["ingest"] }],
    }, { dependsOn: wiring.dependsOn });

    return {
        apiUrl: `http://localhost:${cfg.apiPort}`,
        resources: [api, ingest],
    };
}
