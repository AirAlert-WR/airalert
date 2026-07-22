/**
 * datastore · aws deploy — DynamoDB tables as a Pulumi ComponentResource.
 *
 * Exposes the table names as its env contribution, plus the table **ARNs** as a
 * typed output the compute module's Lambda IAM policy scopes itself to — passing
 * that output to the compute component both provides the value and records the
 * dependency (no env string could carry an ARN).
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { type EnvMap } from "../../config.ts";
import { ENV } from "../module.ts";

export class AwsDatastore extends pulumi.ComponentResource {
    /** Env fragment injected into the services (table names). */
    readonly env: EnvMap;
    /** Table ARNs for the compute Lambda IAM policy. */
    readonly tableArns: pulumi.Output<string>[];

    constructor(name: string, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:datastore:Dynamo", name, {}, opts);

        const devices = new aws.dynamodb.Table("devices", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "id",
            attributes: [{ name: "id", type: "S" }],
        }, { parent: this });
        const slots = new aws.dynamodb.Table("slots", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "id",
            attributes: [{ name: "id", type: "S" }],
        }, { parent: this });
        const measurements = new aws.dynamodb.Table("measurements", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "device_id",
            rangeKey: "ts",
            attributes: [
                { name: "device_id", type: "S" },
                { name: "ts", type: "S" },
            ],
        }, { parent: this });

        this.env = {
            [ENV.DEVICES_TABLE]: devices.name,
            [ENV.SLOTS_TABLE]: slots.name,
            [ENV.MEASUREMENTS_TABLE]: measurements.name,
        };
        this.tableArns = [devices.arn, slots.arn, measurements.arn];
        this.registerOutputs({ env: this.env, tableArns: this.tableArns });
    }
}
