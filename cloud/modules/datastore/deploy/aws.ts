/**
 * datastore · aws deploy — DynamoDB tables.
 *
 * A `Deploy` (contract.ts): provisions the three registration-model tables and
 * returns their names as env bind points. The table **ARNs** are published via
 * `exports` so the compute module's Lambda IAM policy can scope itself to them
 * (env strings can't carry that) — read as `ctx.results.datastore.exports`.
 */
import * as aws from "@pulumi/aws";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";

export const deploy: Deploy = (): DeployResult => {
    const devices = new aws.dynamodb.Table("devices", {
        billingMode: "PAY_PER_REQUEST",
        hashKey: "id",
        attributes: [{ name: "id", type: "S" }],
    });
    const slots = new aws.dynamodb.Table("slots", {
        billingMode: "PAY_PER_REQUEST",
        hashKey: "id",
        attributes: [{ name: "id", type: "S" }],
    });
    const measurements = new aws.dynamodb.Table("measurements", {
        billingMode: "PAY_PER_REQUEST",
        hashKey: "device_id",
        rangeKey: "ts",
        attributes: [
            { name: "device_id", type: "S" },
            { name: "ts", type: "S" },
        ],
    });

    return {
        env: {
            [ENV.DEVICES_TABLE]: devices.name,
            [ENV.SLOTS_TABLE]: slots.name,
            [ENV.MEASUREMENTS_TABLE]: measurements.name,
        },
        exports: {
            devicesArn: devices.arn,
            slotsArn: slots.arn,
            measurementsArn: measurements.arn,
        },
        resources: [devices, slots, measurements],
    };
};
