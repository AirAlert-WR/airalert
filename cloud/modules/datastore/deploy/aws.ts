/**
 * datastore · aws deploy — Amazon RDS for PostgreSQL (ComponentResource).
 *
 * The same engine as the docker container, so the same `postgres.ts` runtime
 * adapter serves both — only the `DATABASE_URL` differs. Exposes that URL as its
 * env contribution; nothing else is needed (auth is the DB password in the URL).
 *
 * NOTE (dev-grade): the instance is publicly reachable with a security group
 * open on 5432, so a non-VPC Lambda can connect over the endpoint. Production
 * would place RDS in a private subnet, put the Lambda in the VPC, and front the
 * connections with RDS Proxy (Lambda + Postgres connection pooling). Kept simple
 * here because aws is the reference target; docker is the primary one.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";

export interface AwsDatastoreArgs {
    /** Database credentials + name (the instance owns these; the password is a secret). */
    pgUser: string;
    pgPassword: pulumi.Input<string>;
    pgDb: string;
}

export class AwsDatastore extends pulumi.ComponentResource {
    /** Env fragment injected into the services (the RDS connection URL). */
    readonly env: EnvMap;

    constructor(name: string, args: AwsDatastoreArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:datastore:Rds", name, {}, opts);

        const sg = new aws.ec2.SecurityGroup(`${name}-sg`, {
            description: "AirAlert RDS Postgres — dev access",
            ingress: [{ protocol: "tcp", fromPort: 5432, toPort: 5432, cidrBlocks: ["0.0.0.0/0"] }],
            egress: [{ protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] }],
        }, { parent: this });

        const db = new aws.rds.Instance(name, {
            engine: "postgres",
            engineVersion: "16",
            instanceClass: "db.t3.micro",
            allocatedStorage: 20,
            dbName: args.pgDb,
            username: args.pgUser,
            password: args.pgPassword,
            publiclyAccessible: true,
            skipFinalSnapshot: true,
            vpcSecurityGroupIds: [sg.id],
        }, { parent: this });

        this.env = {
            [ENV.DATABASE_URL]: pulumi.interpolate`postgres://${args.pgUser}:${args.pgPassword}@${db.address}:5432/${args.pgDb}`,
        };
        this.registerOutputs({ env: this.env });
    }
}
