/**
 * datastore · docker deploy — PostgreSQL as a Pulumi ComponentResource.
 *
 * A plain `ComponentResource`: it provisions the native resources (as children)
 * and exposes its env contribution (`DATABASE_URL`). `stack.ts` wires it by
 * passing the component itself as a dependent's `dependsOn` and by reading `env`
 * — no bespoke deploy framework. Also creates the empty `fusionauth` database so
 * the auth module can use it.
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg, type EnvMap, IMAGES } from "../../config.ts";
import { ENV } from "../module.ts";

export interface DockerDatastoreArgs {
    /** The shared docker network every container joins. */
    network: pulumi.Input<string>;
}

export class DockerDatastore extends pulumi.ComponentResource {
    /** Env fragment injected into the services that consume the datastore. */
    readonly env: EnvMap;

    constructor(name: string, args: DockerDatastoreArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:datastore:Postgres", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: IMAGES.postgres,
            keepLocally: true,
        }, { parent: this });
        const volume = new docker.Volume(`${name}-data`, {}, { parent: this });
        new docker.Container(name, {
            name: "airalert-postgres",
            image: image.imageId,
            restart: "unless-stopped",
            envs: [
                `POSTGRES_USER=${cfg.pgUser}`,
                `POSTGRES_PASSWORD=${cfg.pgPassword}`,
                `POSTGRES_DB=${cfg.pgDb}`,
            ],
            networksAdvanced: [{ name: args.network, aliases: ["postgres"] }],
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
            [ENV.DATABASE_URL]:
                `postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        };
        this.registerOutputs({ env: this.env });
    }
}
