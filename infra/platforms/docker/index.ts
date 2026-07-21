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
import { PostgresComponent } from "./postgres.ts";
import { MinioComponent } from "./minio.ts";
import { EmqxComponent } from "./emqx.ts";
import { FusionAuthComponent } from "./fusionauth.ts";
import { ServicesComponent } from "./services.ts";

/**
 * Self-hosted target: every component is a Pulumi ComponentResource running as
 * Docker containers on one network — PostgreSQL, MinIO, EMQX and FusionAuth,
 * plus the api/ingest services. Dependents wait on the component (and thus all
 * its children) via `resources`.
 */
export class DockerPlatform implements Platform {
    private readonly network = new docker.Network("airalert-net", { name: "airalert" });

    datastore(): ComponentResult {
        const pg = new PostgresComponent("postgres", { network: this.network });
        return { env: pg.env, resources: [pg] };
    }

    objectStore(): ComponentResult {
        const minio = new MinioComponent("minio", { network: this.network });
        return { env: minio.env, resources: [minio] };
    }

    broker(dependsOn: pulumi.Resource[]): BrokerResult {
        const emqx = new EmqxComponent("emqx", { network: this.network }, { dependsOn });
        return { env: emqx.env, resources: [emqx], device: emqx.device };
    }

    auth(dependsOn: pulumi.Resource[]): AuthResult {
        const fa = new FusionAuthComponent("fusionauth", { network: this.network }, { dependsOn });
        return { env: fa.env, resources: [fa], issuer: fa.issuer };
    }

    compute(wiring: ServiceWiring): ComputeResult {
        const services = new ServicesComponent("services", {
            network: this.network,
            apiEnv: wiring.apiEnv,
            ingestEnv: wiring.ingestEnv,
        }, { dependsOn: wiring.dependsOn });
        return { apiUrl: services.apiUrl, resources: [services] };
    }
}
