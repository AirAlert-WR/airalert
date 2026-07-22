/**
 * datastore · docker deploy — PostgreSQL container.
 *
 * A `Deploy` (contract.ts): given the wiring context it provisions the native
 * resource and returns the env bind points + resources. Also creates the empty
 * `fusionauth` database so the auth module can put its schema there.
 */
import * as docker from "@pulumi/docker";
import { cfg, IMAGES } from "../../config.ts";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";

export const deploy: Deploy = (ctx): DeployResult => {
    const image = new docker.RemoteImage("postgres-image", {
        name: IMAGES.postgres,
        keepLocally: true,
    });
    const volume = new docker.Volume("postgres-data", {});
    const container = new docker.Container("postgres", {
        name: "airalert-postgres",
        image: image.imageId,
        restart: "unless-stopped",
        envs: [
            `POSTGRES_USER=${cfg.pgUser}`,
            `POSTGRES_PASSWORD=${cfg.pgPassword}`,
            `POSTGRES_DB=${cfg.pgDb}`,
        ],
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["postgres"] }],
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
    }, { dependsOn: ctx.dependsOn });

    return {
        env: {
            [ENV.DATABASE_URL]:
                `postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        },
        resources: [container],
    };
};
