import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type { EnvMap } from "../../interfaces.ts";
import { IMAGES } from "./stack.ts";

export interface MinioArgs {
    network: docker.Network;
}

/** MinIO — the docker platform's S3-compatible object store. */
export class MinioComponent extends pulumi.ComponentResource {
    public readonly container: docker.Container;
    public readonly env: EnvMap;

    constructor(name: string, args: MinioArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:docker:Minio", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: IMAGES.minio,
            keepLocally: true,
        }, { parent: this });

        const volume = new docker.Volume(`${name}-data`, {}, { parent: this });

        this.container = new docker.Container(name, {
            name: "airalert-minio",
            image: image.imageId,
            restart: "unless-stopped",
            command: ["server", "/data", "--console-address", ":9001"],
            envs: [
                `MINIO_ROOT_USER=${cfg.minioUser}`,
                `MINIO_ROOT_PASSWORD=${cfg.minioPassword}`,
            ],
            networksAdvanced: [{ name: args.network.name, aliases: ["minio"] }],
            volumes: [{ volumeName: volume.name, containerPath: "/data" }],
            ports: [
                { internal: 9000, external: cfg.minioPort },
                { internal: 9001, external: cfg.minioConsolePort },
            ],
        }, { parent: this });

        this.env = {
            S3_ENDPOINT: "http://minio:9000",
            S3_PUBLIC_ENDPOINT: cfg.s3PublicEndpoint,
            S3_BUCKET: cfg.bucket,
            S3_ACCESS_KEY_ID: cfg.minioUser,
            S3_SECRET_ACCESS_KEY: cfg.minioPassword,
            S3_FORCE_PATH_STYLE: "true",
        };

        this.registerOutputs({ env: this.env });
    }
}
