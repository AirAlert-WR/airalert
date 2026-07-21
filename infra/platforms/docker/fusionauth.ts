import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type { EnvMap } from "../../interfaces.ts";
import { buildKickstart } from "./config/fusionauth.ts";

export interface FusionAuthArgs {
    network: docker.Network;
}

/**
 * FusionAuth — single-container OIDC provider for the docker platform. Uses the
 * shared Postgres (its own `fusionauth` database) and the database search
 * engine (no Elasticsearch). A Kickstart file provisions the tenant, the
 * web-panel application and an initial user on first boot.
 */
export class FusionAuthComponent extends pulumi.ComponentResource {
    public readonly container: docker.Container;
    public readonly env: EnvMap;
    public readonly issuer: string;

    constructor(name: string, args: FusionAuthArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:docker:FusionAuth", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: "fusionauth/fusionauth-app:1.53.1",
            keepLocally: true,
        }, { parent: this });

        this.issuer = "http://fusionauth:9011";
        const kickstart = buildKickstart({
            adminEmail: "admin@airalert.local",
            adminPassword: "admin",
            apiKey: "airalert-bootstrap-key-change-me",
            applicationId: "e9fdb985-9173-4e01-9d73-ac2d60d1dc8e",
            redirectUris: ["http://localhost:5173/*", "http://localhost:8000/*"],
            originUris: ["http://localhost:5173", "http://localhost:8000"],
            logoutUrl: "http://localhost:5173",
        });

        this.container = new docker.Container(name, {
            name: "airalert-fusionauth",
            image: image.imageId,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network.name, aliases: ["fusionauth"] }],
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
        }, { parent: this });

        this.env = { OIDC_ISSUER: this.issuer };

        this.registerOutputs({ env: this.env, issuer: this.issuer });
    }
}
