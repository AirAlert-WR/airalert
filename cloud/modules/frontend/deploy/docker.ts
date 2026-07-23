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
export interface DockerFrontendArgs {
    network: pulumi.Input<string>;
    /** Host-published ports + auth toggle (the instance owns these). */
    apiPort: number;
    authEnabled: boolean;
    authPort: number;
    frontendPort: number;
    /** Absolute repo root — the Docker build context. */
    repoRoot: string;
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
                context: args.repoRoot,
                dockerfile: resolve(args.repoRoot, "cloud/modules/frontend/runtime/Dockerfile"),
                platform: "linux/amd64",
                args: {
                    VITE_API_URL: `http://localhost:${args.apiPort}`,
                    // OIDC is opt-in; empty issuer/client disables login in the SPA.
                    VITE_OIDC_ISSUER: args.authEnabled ? `http://localhost:${args.authPort}` : "",
                    VITE_OIDC_CLIENT_ID: "",
                    VITE_OIDC_REDIRECT: `http://localhost:${args.frontendPort}`,
                },
            },
        }, { parent: this });

        new docker.Container(name, {
            name: "airalert-frontend",
            image: image.imageName,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network, aliases: ["frontend"] }],
            ports: [{ internal: 80, external: args.frontendPort }],
        }, { parent: this });

        this.frontendUrl = `http://localhost:${args.frontendPort}`;
        this.registerOutputs({ frontendUrl: this.frontendUrl });
    }
}
