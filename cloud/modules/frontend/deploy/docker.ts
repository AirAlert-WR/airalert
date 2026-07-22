/**
 * frontend · docker deploy — build the SPA and serve it behind nginx (ComponentResource).
 *
 * The VITE_* values are baked into the bundle at build time (Vite has no server
 * runtime), so they are passed as Docker build args. They derive from cfg — for
 * docker everything is on localhost. `stack.ts` passes the compute component as
 * `dependsOn` so the api it points at exists first.
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { resolve } from "node:path";
import { cfg, repoRoot } from "../../config.ts";

export interface DockerFrontendArgs {
    network: pulumi.Input<string>;
}

export class DockerFrontend extends pulumi.ComponentResource {
    /** Base URL the dashboard is served on. */
    readonly frontendUrl: pulumi.Input<string>;

    constructor(name: string, args: DockerFrontendArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:frontend:Spa", name, {}, opts);

        const image = new docker.Image(`${name}-image`, {
            imageName: "airalert/frontend:latest",
            skipPush: true,
            build: {
                context: repoRoot,
                dockerfile: resolve(repoRoot, "cloud/modules/frontend/runtime/Dockerfile"),
                platform: "linux/amd64",
                args: {
                    VITE_API_URL: `http://localhost:${cfg.apiPort}`,
                    // OIDC is opt-in; empty issuer/client disables login in the SPA.
                    VITE_OIDC_ISSUER: cfg.authEnabled ? `http://localhost:${cfg.authPort}` : "",
                    VITE_OIDC_CLIENT_ID: "",
                    VITE_OIDC_REDIRECT: `http://localhost:${cfg.frontendPort}`,
                },
            },
        }, { parent: this });

        new docker.Container(name, {
            name: "airalert-frontend",
            image: image.imageName,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network, aliases: ["frontend"] }],
            ports: [{ internal: 80, external: cfg.frontendPort }],
        }, { parent: this });

        this.frontendUrl = `http://localhost:${cfg.frontendPort}`;
        this.registerOutputs({ frontendUrl: this.frontendUrl });
    }
}
