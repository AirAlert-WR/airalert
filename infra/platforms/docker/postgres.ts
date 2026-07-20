import * as docker from "@pulumi/docker";
import { cfg } from "../../config.ts";
import type { ComponentResult } from "../../interfaces.ts";

/** PostgreSQL container — the docker platform's datastore. Also provisions an
 * empty `fusionauth` database so FusionAuth can create its schema there. */
export function createPostgres(network: docker.Network): ComponentResult & { container: docker.Container } {
    const image = new docker.RemoteImage("postgres-image", {
        name: "postgres:16-alpine",
        keepLocally: true,
    });

    const volume = new docker.Volume("pgdata", {});

    const container = new docker.Container("postgres", {
        name: "airalert-postgres",
        image: image.imageId,
        restart: "unless-stopped",
        envs: [
            `POSTGRES_USER=${cfg.pgUser}`,
            `POSTGRES_PASSWORD=${cfg.pgPassword}`,
            `POSTGRES_DB=${cfg.pgDb}`,
        ],
        networksAdvanced: [{ name: network.name, aliases: ["postgres"] }],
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
    });

    return {
        container,
        resources: [container],
        env: {
            DATABASE_URL: `postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        },
    };
}
