/**
 * AirAlert composition — the collection's public wiring API.
 *
 * `composeStack(instance)` builds the whole deployment from an explicit
 * {@link InstanceConfig}: it resolves each module's platform (loudly — see
 * {@link resolvePlatform}), validates the declarative cross-module constraints,
 * resolves the instance's secret references (Pulumi-secret semantics, with a
 * platform-gated fallback), and constructs the per-platform ComponentResources.
 * It knows the modules; it does not know any concrete instance.
 *
 * `stack.ts` is the thin dev entry: it reads Pulumi config into an InstanceConfig
 * and calls this. Behaviour is preserving for the docker dev path (same resource
 * names/parents); the deliberate, named behaviour changes are: secrets now carry
 * Pulumi-secret semantics and an unset slot on an aws path is a hard error, and
 * an explicitly requested unsupported platform is a hard error (both before any
 * resource is constructed).
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import type { Platform } from "@airalert/shared/targets.ts";
import { cfg, FUSIONAUTH_KICKSTART, IMAGES, repoRoot } from "./modules/config.ts";
import {
    decideSecret,
    type ModuleDescriptor,
    resolvePlatform,
    type SecretKey,
    secretSlot,
    validatePlatformConstraints,
} from "./modules/descriptor.ts";
import { descriptor as datastoreDesc } from "./modules/datastore/module.ts";
import { descriptor as brokerDesc } from "./modules/broker/module.ts";
import { descriptor as authDesc, ENV as AUTH } from "./modules/auth/module.ts";
import { descriptor as computeDesc } from "./modules/compute/module.ts";
import { descriptor as frontendDesc } from "./modules/frontend/module.ts";
import { DockerDatastore } from "./modules/datastore/deploy/docker.ts";
import { AwsDatastore } from "./modules/datastore/deploy/aws.ts";
import { DockerBroker } from "./modules/broker/deploy/docker.ts";
import { AwsBroker } from "./modules/broker/deploy/aws.ts";
import { DockerAuth } from "./modules/auth/deploy/docker.ts";
import { AwsAuth } from "./modules/auth/deploy/aws.ts";
import { DockerCompute } from "./modules/compute/deploy/docker.ts";
import { AwsCompute } from "./modules/compute/deploy/aws.ts";
import { DockerFrontend } from "./modules/frontend/deploy/docker.ts";

export type ModuleName = "datastore" | "broker" | "auth" | "compute" | "frontend";

/**
 * Secret **references** an instance supplies — never values (G4). Consumed via
 * {@link decideSecret}: a provided reference is wrapped with Pulumi-secret
 * semantics; an unset slot falls back to the collection's dev default on docker
 * (with a warning) but is a hard error on an aws path.
 */
export interface SecretRefs {
    pgPassword?: pulumi.Input<string>;
    mqttServicePassword?: pulumi.Input<string>;
    registrationPassword?: pulumi.Input<string>;
    bootstrapToken?: pulumi.Input<string>;
}

// Per-module parameter overrides — exactly the surface configurable via Pulumi
// config today (image tags, published ports). An instance value takes precedence
// over the Pulumi config default; each is a narrow, typed interface.
export interface DatastoreParams {
    /** Postgres image ref. */
    image?: string;
}
export interface BrokerParams {
    /** EMQX image ref. */
    image?: string;
    /** Published MQTT port. */
    mqttPort?: number;
    /** Published EMQX dashboard port. */
    emqxDashboardPort?: number;
}
export interface AuthParams {
    /** FusionAuth image ref (docker). */
    image?: string;
    /** Published auth port. */
    authPort?: number;
}
export interface ComputeParams {
    /** Published api port. */
    apiPort?: number;
}
export interface FrontendParams {
    /** Published frontend port. */
    frontendPort?: number;
}

/** Per-module parameter overrides. */
export interface InstanceParams {
    datastore?: DatastoreParams;
    broker?: BrokerParams;
    auth?: AuthParams;
    compute?: ComputeParams;
    frontend?: FrontendParams;
}

/** Everything an instance decides: topology (platforms), params, secrets. */
export interface InstanceConfig {
    platforms: Partial<Record<ModuleName, Platform>> & { default: Platform };
    params?: InstanceParams;
    secrets?: SecretRefs;
}

/** The stack's outputs (re-exported by the entry as Pulumi stack outputs). */
export interface StackOutputs {
    apiUrl: pulumi.Input<string>;
    frontendUrl: pulumi.Input<string>;
    oidcIssuer: pulumi.Input<string> | undefined;
    mqttEndpoint: string;
    emqxDashboardUrl: string;
    authUrl: string;
}

const DESCRIPTORS: ModuleDescriptor[] = [datastoreDesc, brokerDesc, authDesc, computeDesc, frontendDesc];

export function composeStack(instance: InstanceConfig): StackOutputs {
    const params = instance.params ?? {};

    // --- Platform resolution (loud) --- an explicit unsupported target throws;
    // one only derived from the default degrades to the module default + warning.
    const resolutions = DESCRIPTORS.map((d) =>
        resolvePlatform(d, instance.platforms[d.name as ModuleName], instance.platforms.default)
    );
    resolutions.forEach((r) => {
        if (r.warning) pulumi.log.warn(r.warning);
    });
    const chosen: Record<string, Platform> = Object.fromEntries(
        DESCRIPTORS.map((d, i) => [d.name, resolutions[i].platform]),
    );
    validatePlatformConstraints(DESCRIPTORS, chosen);

    // --- Secrets --- resolved before any resource: an unset slot on an aws path
    // throws here (never a dev default in production, G4). A provided reference
    // and every dev default carry Pulumi-secret semantics, so no value appears in
    // the state cleartext or the preview diff.
    const resolveSecret = (key: SecretKey): pulumi.Output<string> => {
        const slot = secretSlot(key);
        const provided = instance.secrets?.[key];
        const decision = decideSecret(slot, provided !== undefined, chosen[slot.gate]);
        if (decision.source === "provided") return pulumi.secret(provided as pulumi.Input<string>);
        pulumi.log.warn(decision.warning);
        return pulumi.secret(decision.dev);
    };
    const pgPassword = resolveSecret("pgPassword");
    const bootstrapToken = resolveSecret("bootstrapToken");
    // The MQTT/registration passwords are only consumed by the docker broker
    // (aws uses IoT certs), so they are resolved only then — never gating aws.
    const brokerSecrets = chosen.broker === "docker"
        ? {
            mqttServicePassword: resolveSecret("mqttServicePassword"),
            registrationPassword: resolveSecret("registrationPassword"),
        }
        : undefined;

    // --- Resolved params (instance override, else Pulumi config default) ---
    const postgresImage = params.datastore?.image ?? IMAGES.postgres;
    const emqxImage = params.broker?.image ?? IMAGES.emqx;
    const fusionauthImage = params.auth?.image ?? IMAGES.fusionauth;
    const apiPort = params.compute?.apiPort ?? cfg.apiPort;
    const authPort = params.auth?.authPort ?? cfg.authPort;
    const mqttPort = params.broker?.mqttPort ?? cfg.mqttPort;
    const emqxDashboardPort = params.broker?.emqxDashboardPort ?? cfg.emqxDashboardPort;
    const frontendPort = params.frontend?.frontendPort ?? cfg.frontendPort;

    // The shared docker network. The frontend is docker-only (its fallback), so a
    // stack always has at least one container that joins it.
    const net = new docker.Network("airalert-net", { name: "airalert" });

    const pg = { pgUser: cfg.pgUser, pgPassword, pgDb: cfg.pgDb };

    // --- datastore ---
    const datastore = chosen.datastore === "aws"
        ? new AwsDatastore("datastore", pg)
        : new DockerDatastore("datastore", { network: net.name, image: postgresImage, ...pg });

    // --- broker --- (docker EMQX starts after Postgres; a runtime dep Pulumi can't infer)
    const broker = chosen.broker === "aws" ? new AwsBroker("broker") : new DockerBroker("broker", {
        network: net.name,
        image: emqxImage,
        ...pg,
        mqttPort,
        emqxDashboardPort,
        mqttServiceUser: cfg.mqttServiceUser,
        mqttServicePassword: brokerSecrets!.mqttServicePassword,
        registrationUser: cfg.registrationUser,
        registrationPassword: brokerSecrets!.registrationPassword,
        deviceMqttHost: cfg.deviceMqttHost,
        deviceMqttUseTls: cfg.deviceMqttUseTls,
    }, { dependsOn: [datastore] });

    // --- auth --- (docker FusionAuth uses the shared Postgres)
    const auth = chosen.auth === "aws"
        ? new AwsAuth("auth", {
            authEnabled: cfg.authEnabled,
            awsRegion: cfg.awsRegion,
            bootstrapToken,
        })
        : new DockerAuth("auth", {
            network: net.name,
            image: fusionauthImage,
            kickstart: FUSIONAUTH_KICKSTART,
            authEnabled: cfg.authEnabled,
            authPort,
            bootstrapToken,
            pgUser: cfg.pgUser,
            pgPassword,
        }, { dependsOn: [datastore] });

    // The composed service env every compute service receives.
    const serviceEnv = { ...datastore.env, ...broker.env, ...auth.env };

    // --- compute ---
    const compute = (() => {
        if (chosen.compute === "aws") {
            // The constraint validator above already guarantees compute/aws implies
            // auth/datastore/broker on aws, so these narrowing casts are safe.
            return new AwsCompute("compute", {
                env: serviceEnv,
                userPoolArn: (auth as AwsAuth).userPoolArn,
                retriggerQueueArn: (broker as AwsBroker).retriggerQueueArn,
            }, { dependsOn: [datastore, broker, auth] });
        }
        return new DockerCompute("compute", {
            network: net.name,
            env: serviceEnv,
            apiPort,
            repoRoot,
        }, { dependsOn: [datastore, broker, auth] });
    })();

    // --- frontend --- (docker-only; served after the api exists)
    const frontend = new DockerFrontend("frontend", {
        network: net.name,
        apiPort,
        authEnabled: cfg.authEnabled,
        authPort,
        frontendPort,
        repoRoot,
    }, { dependsOn: [compute] });

    return {
        apiUrl: compute.apiUrl,
        frontendUrl: frontend.frontendUrl,
        oidcIssuer: auth.env[AUTH.OIDC_ISSUER],
        mqttEndpoint: `mqtt://localhost:${mqttPort}`,
        emqxDashboardUrl: `http://localhost:${emqxDashboardPort}`,
        authUrl: `http://localhost:${authPort}`,
    };
}
