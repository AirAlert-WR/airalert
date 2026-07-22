/**
 * frontend · docker deploy — build the SPA and serve it behind nginx.
 *
 * The VITE_* values are baked into the bundle at build time (Vite has no server
 * runtime), so they are passed as Docker build args. They derive from cfg — for
 * docker everything is on localhost: the api on `apiPort`, FusionAuth on
 * `authPort`. Depends on nothing at deploy time, but is wired after compute so
 * the api it points at exists.
 */
import * as docker from "@pulumi/docker";
import { resolve } from "node:path";
import { cfg, repoRoot } from "../../config.ts";
import type { Deploy, DeployResult } from "../../contract.ts";

export const deploy: Deploy = (ctx): DeployResult => {
    const apiUrl = `http://localhost:${cfg.apiPort}`;
    const image = new docker.Image("frontend-image", {
        imageName: "airalert/frontend:latest",
        skipPush: true,
        build: {
            context: repoRoot,
            dockerfile: resolve(repoRoot, "cloud/modules/frontend/runtime/Dockerfile"),
            platform: "linux/amd64",
            args: {
                VITE_API_URL: apiUrl,
                // OIDC is opt-in; empty issuer/client disables login in the SPA.
                VITE_OIDC_ISSUER: cfg.authEnabled ? `http://localhost:${cfg.authPort}` : "",
                VITE_OIDC_CLIENT_ID: "",
                VITE_OIDC_REDIRECT: `http://localhost:${cfg.frontendPort}`,
            },
        },
    });

    const container = new docker.Container("frontend", {
        name: "airalert-frontend",
        image: image.imageName,
        restart: "unless-stopped",
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["frontend"] }],
        ports: [{ internal: 80, external: cfg.frontendPort }],
    }, { dependsOn: ctx.dependsOn });

    return {
        env: {},
        exports: { frontendUrl: `http://localhost:${cfg.frontendPort}` },
        resources: [container],
    };
};
