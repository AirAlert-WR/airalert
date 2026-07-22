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
import { cfg, platformFor } from "./modules/config.ts";
import { ENV as AUTH } from "./modules/auth/module.ts";
import { DockerDatastore } from "./modules/datastore/deploy/docker.ts";
import { AwsDatastore } from "./modules/datastore/deploy/aws.ts";
import { DockerBroker } from "./modules/broker/deploy/docker.ts";
import { AwsBroker } from "./modules/broker/deploy/aws.ts";
import { DockerAuth } from "./modules/auth/deploy/docker.ts";
import { AwsAuth } from "./modules/auth/deploy/aws.ts";
import { DockerCompute } from "./modules/compute/deploy/docker.ts";
import { AwsCompute } from "./modules/compute/deploy/aws.ts";
import { DockerFrontend } from "./modules/frontend/deploy/docker.ts";

// The shared docker network. The frontend is docker-only (its fallback), so a
// stack always has at least one container that joins it.
const net = new docker.Network("airalert-net", { name: "airalert" });

// --- datastore ---
const datastore = platformFor("datastore") === "aws"
    ? new AwsDatastore("datastore")
    : new DockerDatastore("datastore", { network: net.name });

// --- broker --- (docker EMQX starts after Postgres; a runtime dep Pulumi can't infer)
const broker = platformFor("broker") === "aws"
    ? new AwsBroker("broker")
    : new DockerBroker("broker", { network: net.name }, { dependsOn: [datastore] });

// --- auth --- (docker FusionAuth uses the shared Postgres)
const auth = platformFor("auth") === "aws"
    ? new AwsAuth("auth")
    : new DockerAuth("auth", { network: net.name }, { dependsOn: [datastore] });

// The composed service env every compute service receives.
const serviceEnv = { ...datastore.env, ...broker.env, ...auth.env };

// --- compute --- (aws needs the auth pool ARN for the gateway authorizer;
// the datastore is reached via DATABASE_URL in serviceEnv, so it must be
// datastore/aws — RDS — not the docker container the Lambda couldn't reach)
const compute = (() => {
    if (platformFor("compute") === "aws") {
        if (!(auth instanceof AwsAuth)) {
            throw new Error("compute/aws requires auth/aws (the API Gateway authorizer needs the user-pool ARN).");
        }
        if (!(datastore instanceof AwsDatastore)) {
            throw new Error("compute/aws requires datastore/aws (the Lambda reaches RDS via DATABASE_URL, not the docker container).");
        }
        if (!(broker instanceof AwsBroker)) {
            throw new Error("compute/aws requires broker/aws (the retrigger uses the broker's SQS delay queue).");
        }
        return new AwsCompute("compute", {
            env: serviceEnv,
            userPoolArn: auth.userPoolArn,
            retriggerQueueArn: broker.retriggerQueueArn,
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
