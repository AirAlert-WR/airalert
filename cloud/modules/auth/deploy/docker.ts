/**
 * auth · docker deploy — FusionAuth (single container, OIDC) as a ComponentResource.
 *
 * Uses the shared Postgres (its own `fusionauth` database, created by the
 * datastore) and the database search engine (no Elasticsearch). A Kickstart file
 * provisions the tenant, the web-panel application and an initial user on first
 * boot. `stack.ts` passes the datastore component as `dependsOn`.
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";
import { buildKickstart, type KickstartOptions } from "./kickstart.ts";

export interface DockerAuthArgs {
    network: pulumi.Input<string>;
    /** FusionAuth image ref (collection SSOT). */
    image: string;
    /** Kickstart provisioning inputs (collection SSOT). */
    kickstart: KickstartOptions;
    /** Auth config the instance owns (bootstrapToken is a secret). */
    authEnabled: boolean;
    authPort: number;
    bootstrapToken: pulumi.Input<string>;
    /** Shared Postgres credentials (FusionAuth uses its own database on it; the password is a secret). */
    pgUser: string;
    pgPassword: pulumi.Input<string>;
}

export class DockerAuth extends pulumi.ComponentResource {
    readonly env: EnvMap;

    constructor(name: string, args: DockerAuthArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:auth:FusionAuth", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: args.image,
            keepLocally: true,
        }, { parent: this });

        const issuer = "http://fusionauth:9011";
        const kickstart = buildKickstart(args.kickstart);

        new docker.Container(name, {
            name: "airalert-fusionauth",
            image: image.imageId,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network, aliases: ["fusionauth"] }],
            envs: [
                `DATABASE_URL=jdbc:postgresql://postgres:5432/fusionauth`,
                `DATABASE_ROOT_USERNAME=${args.pgUser}`,
                pulumi.interpolate`DATABASE_ROOT_PASSWORD=${args.pgPassword}`,
                `DATABASE_USERNAME=${args.pgUser}`,
                pulumi.interpolate`DATABASE_PASSWORD=${args.pgPassword}`,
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
            ports: [{ internal: 9011, external: args.authPort }],
        }, { parent: this });

        this.env = {
            [ENV.OIDC_ISSUER]: issuer,
            [ENV.AUTH_ENABLED]: String(args.authEnabled),
            [ENV.BOOTSTRAP_TOKEN]: args.bootstrapToken,
        };
        this.registerOutputs({ env: this.env });
    }
}
