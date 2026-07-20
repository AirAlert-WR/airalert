import * as docker from "@pulumi/docker";
import { cfg } from "../config.ts";

/** PostgreSQL container (controllers, credentials, measurements). */
export function createPostgres(network: docker.Network) {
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
        ports: [{ internal: 5432, external: 5432 }],
        healthcheck: {
            tests: ["CMD-SHELL", `pg_isready -U ${cfg.pgUser}`],
            interval: "5s",
            timeout: "5s",
            retries: 10,
        },
    });

    return { container, image };
}
