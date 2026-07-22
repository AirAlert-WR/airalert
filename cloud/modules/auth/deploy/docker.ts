/**
 * auth · docker deploy — FusionAuth (single container, OIDC).
 *
 * Uses the shared Postgres (its own `fusionauth` database, created by the
 * datastore deploy) and the database search engine (no Elasticsearch). A
 * Kickstart file provisions the tenant, the web-panel application and an initial
 * user on first boot. Depends on the datastore being up (`ctx.dependsOn`).
 */
import * as docker from "@pulumi/docker";
import { cfg, FUSIONAUTH_KICKSTART, IMAGES } from "../../config.ts";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";
import { buildKickstart } from "./kickstart.ts";

export const deploy: Deploy = (ctx): DeployResult => {
    const image = new docker.RemoteImage("fusionauth-image", {
        name: IMAGES.fusionauth,
        keepLocally: true,
    });

    const issuer = "http://fusionauth:9011";
    const kickstart = buildKickstart(FUSIONAUTH_KICKSTART);

    const container = new docker.Container("fusionauth", {
        name: "airalert-fusionauth",
        image: image.imageId,
        restart: "unless-stopped",
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["fusionauth"] }],
        envs: [
            `DATABASE_URL=jdbc:postgresql://postgres:5432/fusionauth`,
            `DATABASE_ROOT_USERNAME=${cfg.pgUser}`,
            `DATABASE_ROOT_PASSWORD=${cfg.pgPassword}`,
            `DATABASE_USERNAME=${cfg.pgUser}`,
            `DATABASE_PASSWORD=${cfg.pgPassword}`,
            `FUSIONAUTH_APP_MEMORY=512M`,
            `FUSIONAUTH_APP_RUNTIME_MODE=development`,
            `FUSIONAUTH_APP_URL=http://fusionauth:9011`,
            `SEARCH_TYPE=database`,
            `FUSIONAUTH_APP_KICKSTART_FILE=/usr/local/fusionauth/kickstart/kickstart.json`,
        ],
        uploads: [{
            file: "/usr/local/fusionauth/kickstart/kickstart.json",
            content: kickstart,
        }],
        ports: [{ internal: 9011, external: cfg.authPort }],
    }, { dependsOn: ctx.dependsOn });

    return {
        env: {
            [ENV.OIDC_ISSUER]: issuer,
            [ENV.AUTH_ENABLED]: String(cfg.authEnabled),
            [ENV.BOOTSTRAP_TOKEN]: cfg.bootstrapToken,
        },
        resources: [container],
    };
};
