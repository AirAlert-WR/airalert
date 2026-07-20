import * as docker from "@pulumi/docker";
import { resolve } from "node:path";
import { repoRoot } from "../config.ts";

export interface ServiceArgs {
    /** Dockerfile path relative to the repo root. */
    dockerfile: string;
    /** Container environment as `KEY=VALUE` strings. */
    envs: string[];
    /** Optional published ports. */
    ports?: docker.types.input.ContainerPort[];
    /** Network alias for in-cluster discovery. */
    alias: string;
    dependsOn?: docker.Container[];
}

/** Build a Deno service image from the repo and run it as a container. */
export function createService(name: string, network: docker.Network, args: ServiceArgs) {
    const image = new docker.Image(`${name}-image`, {
        imageName: `airalert/${name}:latest`,
        skipPush: true,
        build: {
            context: repoRoot,
            dockerfile: resolve(repoRoot, args.dockerfile),
            platform: "linux/amd64",
        },
    });

    const container = new docker.Container(name, {
        name: `airalert-${name}`,
        image: image.imageName,
        restart: "unless-stopped",
        envs: args.envs,
        networksAdvanced: [{ name: network.name, aliases: [args.alias] }],
        ports: args.ports,
    }, { dependsOn: args.dependsOn });

    return { container, image };
}
