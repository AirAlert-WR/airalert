import type * as pulumi from "@pulumi/pulumi";

/**
 * Platform abstraction.
 *
 * The whole deploy is driven by Pulumi. Each deployment target (docker, aws,
 * azure, …) provides platform-native implementations of these component
 * contracts; `index.ts` composes them without knowing the concrete backend.
 *
 * Components contribute an environment fragment that gets injected into the
 * Deno services (whose backends are chosen at runtime by those env vars — see
 * cloud/services/common), plus the resources downstream pieces must wait for.
 */

export type EnvMap = Record<string, pulumi.Input<string>>;

export interface ComponentResult {
    /** Environment fragment for the services that consume this component. */
    env: EnvMap;
    /** Resources that dependents should `dependsOn`. */
    resources: pulumi.Resource[];
}

/** Broker also exposes how a *device* reaches it (for generated configs). */
export interface BrokerResult extends ComponentResult {
    device: {
        host: pulumi.Input<string>;
        port: pulumi.Input<number>;
        useTls: boolean;
    };
}

/** Auth exposes the OIDC issuer used by services (and later the frontend). */
export interface AuthResult extends ComponentResult {
    issuer: pulumi.Input<string>;
}

/** Wiring handed to `compute()` to run the api + ingest services. */
export interface ServiceWiring {
    apiEnv: EnvMap;
    ingestEnv: EnvMap;
    dependsOn: pulumi.Resource[];
}

export interface ComputeResult {
    apiUrl: pulumi.Input<string>;
    resources: pulumi.Resource[];
}

/** A deployment target. */
export interface Platform {
    /** Persistent store for controllers, credentials and measurements. */
    datastore(): ComponentResult;
    /** Object storage for device config archives. */
    objectStore(): ComponentResult;
    /** MQTT broker. */
    broker(dependsOn: pulumi.Resource[]): BrokerResult;
    /** OIDC identity provider. */
    auth(dependsOn: pulumi.Resource[]): AuthResult;
    /** Run the api + ingest services with the composed env. */
    compute(wiring: ServiceWiring): ComputeResult;
}
