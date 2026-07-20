import * as docker from "@pulumi/docker";
import type * as pulumi from "@pulumi/pulumi";
import type {
    AuthResult,
    BrokerResult,
    ComponentResult,
    ComputeResult,
    Platform,
    ServiceWiring,
} from "../../interfaces.ts";
import { createPostgres } from "./postgres.ts";
import { createMinio } from "./minio.ts";
import { createEmqx } from "./emqx.ts";
import { createFusionAuth } from "./fusionauth.ts";
import { createServices } from "./services.ts";

/**
 * Self-hosted target: everything runs as Docker containers on one network —
 * PostgreSQL, MinIO, EMQX and FusionAuth, plus the api/ingest services.
 */
export class DockerPlatform implements Platform {
    private readonly network = new docker.Network("airalert-net", { name: "airalert" });

    datastore(): ComponentResult {
        return createPostgres(this.network);
    }

    objectStore(): ComponentResult {
        return createMinio(this.network);
    }

    broker(dependsOn: pulumi.Resource[]): BrokerResult {
        return createEmqx(this.network, dependsOn);
    }

    auth(dependsOn: pulumi.Resource[]): AuthResult {
        return createFusionAuth(this.network, dependsOn);
    }

    compute(wiring: ServiceWiring): ComputeResult {
        return createServices(this.network, wiring);
    }
}
