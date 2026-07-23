/**
 * AirAlert composition — the collection's public wiring API.
 *
 * `composeStack(instance)` builds the whole deployment from an explicit
 * {@link InstanceConfig}: it resolves each module's platform, validates the
 * declarative cross-module constraints, constructs the per-platform
 * ComponentResources and wires them. It knows the modules; it does not know any
 * concrete instance — an instance (dev here, or an external Pulumi project) is
 * what calls this with its own config.
 *
 * `stack.ts` is the thin dev entry: it reads Pulumi config into an InstanceConfig
 * and calls this. Behaviour is identical to the previous inline program (same
 * resource names/parents → same `pulumi preview`).
 */
import * as docker from "@pulumi/docker";
import type * as pulumi from "@pulumi/pulumi";
import type { Platform } from "@airalert/shared/targets.ts";
import { cfg, FUSIONAUTH_KICKSTART, IMAGES, repoRoot } from "./modules/config.ts";
import { type ModuleDescriptor, validatePlatformConstraints } from "./modules/descriptor.ts";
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
 * Secret **references** an instance supplies — never values (G4). Unset slots
 * fall back to the collection's dev defaults; Phase 3 wires real references
 * (sops-nix/agenix file paths, Pulumi secrets) through here.
 */
export interface SecretRefs {
    pgPassword?: pulumi.Input<string>;
    mqttServicePassword?: pulumi.Input<string>;
    registrationPassword?: pulumi.Input<string>;
    bootstrapToken?: pulumi.Input<string>;
}

/** Per-module parameter overrides (ports, image tags, …). Threaded into the modules in Phase 2.3. */
export interface InstanceParams {
    [module: string]: Record<string, unknown> | undefined;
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
    // Resolve each module's platform (the requested one, or its default if that
    // platform has no implementation) and validate the declared cross-module
    // constraints — before any resource is constructed.
    const requested = (name: string): Platform => instance.platforms[name as ModuleName] ?? instance.platforms.default;
    const resolvePlatform = (d: ModuleDescriptor): Platform => {
        const p = requested(d.name);
        return d.platforms.includes(p) ? p : d.default;
    };
    const chosen: Record<string, Platform> = Object.fromEntries(
        DESCRIPTORS.map((d) => [d.name, resolvePlatform(d)]),
    );
    validatePlatformConstraints(DESCRIPTORS, chosen);

    // The shared docker network. The frontend is docker-only (its fallback), so a
    // stack always has at least one container that joins it.
    const net = new docker.Network("airalert-net", { name: "airalert" });

    // The collection owns the config values; it injects each module's slice
    // (secrets are still dev-default values here — Phase 3 replaces them with the
    // instance's references via `instance.secrets`).
    const pg = { pgUser: cfg.pgUser, pgPassword: cfg.pgPassword, pgDb: cfg.pgDb };

    // --- datastore ---
    const datastore = chosen.datastore === "aws"
        ? new AwsDatastore("datastore", pg)
        : new DockerDatastore("datastore", { network: net.name, image: IMAGES.postgres, ...pg });

    // --- broker --- (docker EMQX starts after Postgres; a runtime dep Pulumi can't infer)
    const broker = chosen.broker === "aws" ? new AwsBroker("broker") : new DockerBroker("broker", {
        network: net.name,
        image: IMAGES.emqx,
        ...pg,
        mqttPort: cfg.mqttPort,
        emqxDashboardPort: cfg.emqxDashboardPort,
        mqttServiceUser: cfg.mqttServiceUser,
        mqttServicePassword: cfg.mqttServicePassword,
        registrationUser: cfg.registrationUser,
        registrationPassword: cfg.registrationPassword,
        deviceMqttHost: cfg.deviceMqttHost,
        deviceMqttUseTls: cfg.deviceMqttUseTls,
    }, { dependsOn: [datastore] });

    // --- auth --- (docker FusionAuth uses the shared Postgres)
    const auth = chosen.auth === "aws"
        ? new AwsAuth("auth", {
            authEnabled: cfg.authEnabled,
            awsRegion: cfg.awsRegion,
            bootstrapToken: cfg.bootstrapToken,
        })
        : new DockerAuth("auth", {
            network: net.name,
            image: IMAGES.fusionauth,
            kickstart: FUSIONAUTH_KICKSTART,
            authEnabled: cfg.authEnabled,
            authPort: cfg.authPort,
            bootstrapToken: cfg.bootstrapToken,
            pgUser: cfg.pgUser,
            pgPassword: cfg.pgPassword,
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
            apiPort: cfg.apiPort,
            repoRoot,
        }, { dependsOn: [datastore, broker, auth] });
    })();

    // --- frontend --- (docker-only; served after the api exists)
    const frontend = new DockerFrontend("frontend", {
        network: net.name,
        apiPort: cfg.apiPort,
        authEnabled: cfg.authEnabled,
        authPort: cfg.authPort,
        frontendPort: cfg.frontendPort,
        repoRoot,
    }, { dependsOn: [compute] });

    return {
        apiUrl: compute.apiUrl,
        frontendUrl: frontend.frontendUrl,
        oidcIssuer: auth.env[AUTH.OIDC_ISSUER],
        mqttEndpoint: `mqtt://localhost:${cfg.mqttPort}`,
        emqxDashboardUrl: `http://localhost:${cfg.emqxDashboardPort}`,
        authUrl: `http://localhost:${cfg.authPort}`,
    };
}
