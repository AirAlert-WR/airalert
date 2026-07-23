/**
 * AirAlert — central Pulumi deploy (the "compose file").
 *
 * The whole system is driven by Pulumi. This program composes the modules: for
 * each one it picks a platform (`<module>Platform` config, else the global
 * default — docker runs everywhere, so it is the fallback), constructs that
 * platform's `ComponentResource`, and wires them together. Wiring is idiomatic
 * Pulumi: env fragments are read off each component's `env`; ordering
 * dependencies that Pulumi can't infer are passed as `dependsOn`; cross-module
 * values (table ARNs, the Cognito pool ARN) are passed as typed constructor
 * args, which both provide the value and record the dependency.
 *
 * Resources are created as a side effect of constructing the components; the
 * stack outputs are the exported bindings at the bottom.
 */
import * as docker from "@pulumi/docker";
import type { Platform } from "@airalert/shared/targets.ts";
import { cfg, platformFor } from "./modules/config.ts";
import { type ModuleDescriptor, validatePlatformConstraints } from "./modules/descriptor.ts";
import { descriptor as authDesc, ENV as AUTH } from "./modules/auth/module.ts";
import { descriptor as datastoreDesc } from "./modules/datastore/module.ts";
import { descriptor as brokerDesc } from "./modules/broker/module.ts";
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

// Resolve each module's platform (the requested one, or its default if that
// platform has no implementation) and validate the cross-module coupling rules
// declared in the descriptors — before any resource is constructed. This
// replaces the former inline instanceof checks; the failing combinations and the
// reason wording are unchanged.
const DESCRIPTORS: ModuleDescriptor[] = [datastoreDesc, brokerDesc, authDesc, computeDesc, frontendDesc];
const resolvedPlatform = (d: ModuleDescriptor): Platform => {
    const requested = platformFor(d.name);
    return d.platforms.includes(requested) ? requested : d.default;
};
const chosen: Record<string, Platform> = Object.fromEntries(
    DESCRIPTORS.map((d) => [d.name, resolvedPlatform(d)]),
);
validatePlatformConstraints(DESCRIPTORS, chosen);

// The shared docker network. The frontend is docker-only (its fallback), so a
// stack always has at least one container that joins it.
const net = new docker.Network("airalert-net", { name: "airalert" });

// --- datastore ---
const datastore = chosen.datastore === "aws"
    ? new AwsDatastore("datastore")
    : new DockerDatastore("datastore", { network: net.name });

// --- broker --- (docker EMQX starts after Postgres; a runtime dep Pulumi can't infer)
const broker = chosen.broker === "aws"
    ? new AwsBroker("broker")
    : new DockerBroker("broker", { network: net.name }, { dependsOn: [datastore] });

// --- auth --- (docker FusionAuth uses the shared Postgres)
const auth = chosen.auth === "aws"
    ? new AwsAuth("auth")
    : new DockerAuth("auth", { network: net.name }, { dependsOn: [datastore] });

// The composed service env every compute service receives.
const serviceEnv = { ...datastore.env, ...broker.env, ...auth.env };

// --- compute --- (aws needs the auth pool ARN for the gateway authorizer;
// the datastore is reached via DATABASE_URL in serviceEnv, so it must be
// datastore/aws — RDS — not the docker container the Lambda couldn't reach)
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
    }, { dependsOn: [datastore, broker, auth] });
})();

// --- frontend --- (docker-only; served after the api exists)
const frontend = new DockerFrontend("frontend", {
    network: net.name,
}, { dependsOn: [compute] });

// --- Outputs ---
export const apiUrl = compute.apiUrl;
export const frontendUrl = frontend.frontendUrl;
export const oidcIssuer = auth.env[AUTH.OIDC_ISSUER];
export const mqttEndpoint = `mqtt://localhost:${cfg.mqttPort}`;
export const emqxDashboardUrl = `http://localhost:${cfg.emqxDashboardPort}`;
export const authUrl = `http://localhost:${cfg.authPort}`;
