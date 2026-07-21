import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type { EnvMap } from "../../interfaces.ts";
import { IMAGES } from "./stack.ts";

export interface PostgresArgs {
    network: docker.Network;
}

/**
 * PostgreSQL — the docker platform's datastore. Also provisions an empty
 * `fusionauth` database so FusionAuth can create its schema there.
 */
export class PostgresComponent extends pulumi.ComponentResource {
    public readonly container: docker.Container;
    public readonly env: EnvMap;

    constructor(name: string, args: PostgresArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:docker:Postgres", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: IMAGES.postgres,
            keepLocally: true,
        }, { parent: this });

        const volume = new docker.Volume(`${name}-data`, {}, { parent: this });

        this.container = new docker.Container(name, {
            name: "airalert-postgres",
            image: image.imageId,
            restart: "unless-stopped",
            envs: [
                `POSTGRES_USER=${cfg.pgUser}`,
                `POSTGRES_PASSWORD=${cfg.pgPassword}`,
                `POSTGRES_DB=${cfg.pgDb}`,
            ],
            networksAdvanced: [{ name: args.network.name, aliases: ["postgres"] }],
            volumes: [{ volumeName: volume.name, containerPath: "/var/lib/postgresql/data" }],
            uploads: [{
                file: "/docker-entrypoint-initdb.d/00-fusionauth-db.sql",
                content: "CREATE DATABASE fusionauth;\n",
            }],
            ports: [{ internal: 5432, external: 5432 }],
            healthcheck: {
                tests: ["CMD-SHELL", `pg_isready -U ${cfg.pgUser}`],
                interval: "5s",
                timeout: "5s",
                retries: 10,
            },
        }, { parent: this });

        this.env = {
            DATABASE_URL: `postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        };

        this.registerOutputs({ env: this.env });
    }
}
