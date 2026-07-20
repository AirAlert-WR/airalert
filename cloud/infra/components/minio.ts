import * as docker from "@pulumi/docker";
import { cfg } from "../config.ts";

/** MinIO container (S3-compatible object storage for device config archives). */
export function createMinio(network: docker.Network) {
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

    return { container, image };
}
