import * as docker from "@pulumi/docker";
import type * as pulumi from "@pulumi/pulumi";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cfg, deployDir } from "../../config.ts";
import type { AuthResult } from "../../interfaces.ts";

/**
 * FusionAuth — single-container OIDC provider for the docker platform. Uses the
 * shared Postgres (its own `fusionauth` database) and the database search
 * engine (no Elasticsearch). A Kickstart file provisions the tenant issuer, the
 * web-panel application and an initial user on first boot.
 */
export function createFusionAuth(network: docker.Network, dependsOn: pulumi.Resource[]): AuthResult {
    const image = new docker.RemoteImage("fusionauth-image", {
        name: "fusionauth/fusionauth-app:1.53.1",
        keepLocally: true,
    });

    const kickstart = readFileSync(resolve(deployDir, "fusionauth/kickstart.json"), "utf-8");
    const issuer = `http://fusionauth:9011`;

    const container = new docker.Container("fusionauth", {
        name: "airalert-fusionauth",
        image: image.imageId,
        restart: "unless-stopped",
        networksAdvanced: [{ name: network.name, aliases: ["fusionauth"] }],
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
    }, { dependsOn });

    return {
        resources: [container],
        issuer,
        env: { OIDC_ISSUER: issuer },
    };
}
