import * as docker from "@pulumi/docker";
import { cfg } from "../../config.ts";
import type { ComponentResult } from "../../interfaces.ts";

/** MinIO container — the docker platform's S3-compatible object store. */
export function createMinio(network: docker.Network): ComponentResult & { container: docker.Container } {
    const image = new docker.RemoteImage("minio-image", {
        name: "minio/minio:latest",
        keepLocally: true,
    });

    const volume = new docker.Volume("miniodata", {});

    const container = new docker.Container("minio", {
        name: "airalert-minio",
        image: image.imageId,
        restart: "unless-stopped",
        command: ["server", "/data", "--console-address", ":9001"],
        envs: [
            `MINIO_ROOT_USER=${cfg.minioUser}`,
            `MINIO_ROOT_PASSWORD=${cfg.minioPassword}`,
        ],
        networksAdvanced: [{ name: network.name, aliases: ["minio"] }],
        volumes: [{ volumeName: volume.name, containerPath: "/data" }],
        ports: [
            { internal: 9000, external: cfg.minioPort },
            { internal: 9001, external: cfg.minioConsolePort },
        ],
    });

    return {
        container,
        resources: [container],
        env: {
            S3_ENDPOINT: "http://minio:9000",
            S3_PUBLIC_ENDPOINT: cfg.s3PublicEndpoint,
            S3_BUCKET: cfg.bucket,
            S3_ACCESS_KEY_ID: cfg.minioUser,
            S3_SECRET_ACCESS_KEY: cfg.minioPassword,
            S3_FORCE_PATH_STYLE: "true",
        },
    };
}
