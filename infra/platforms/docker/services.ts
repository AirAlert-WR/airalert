import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { resolve } from "node:path";
import { cfg, repoRoot } from "../../config.ts";
import type { EnvMap } from "../../interfaces.ts";

export interface ServicesArgs {
    network: docker.Network;
    apiEnv: EnvMap;
    ingestEnv: EnvMap;
}

/** Convert an EnvMap into docker's `KEY=VALUE` env string list. */
function toEnvList(env: EnvMap): pulumi.Input<string>[] {
    return Object.entries(env).map(([k, v]) => pulumi.interpolate`${k}=${v}`);
}

/** The api + ingest Deno services (image build + container) for the docker platform. */
export class ServicesComponent extends pulumi.ComponentResource {
    public readonly apiUrl: string;

    constructor(name: string, args: ServicesArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:docker:Services", name, {}, opts);

        const build = (svc: string, dockerfile: string) =>
            new docker.Image(`${svc}-image`, {
                imageName: `airalert/${svc}:latest`,
                skipPush: true,
                build: {
                    context: repoRoot,
                    dockerfile: resolve(repoRoot, dockerfile),
                    platform: "linux/amd64",
                },
            }, { parent: this });

        const apiImage = build("api", "services/docker/Dockerfile.api");
        const ingestImage = build("ingest", "services/docker/Dockerfile.ingest");

        new docker.Container("api", {
            name: "airalert-api",
            image: apiImage.imageName,
            restart: "unless-stopped",
            envs: toEnvList(args.apiEnv),
            networksAdvanced: [{ name: args.network.name, aliases: ["api"] }],
            ports: [{ internal: 8000, external: cfg.apiPort }],
        }, { parent: this });

        new docker.Container("ingest", {
            name: "airalert-ingest",
            image: ingestImage.imageName,
            restart: "unless-stopped",
            envs: toEnvList(args.ingestEnv),
            networksAdvanced: [{ name: args.network.name, aliases: ["ingest"] }],
        }, { parent: this });

        this.apiUrl = `http://localhost:${cfg.apiPort}`;

        this.registerOutputs({ apiUrl: this.apiUrl });
    }
}
