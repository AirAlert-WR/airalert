/**
 * broker · aws deploy — AWS IoT Core (ComponentResource).
 *
 * A thing type + a permissive device policy; devices connect over mutual TLS on
 * 8883. The IoT endpoint is discovered at deploy time and handed to the device
 * bootstrap via the `DEVICE_MQTT_*` bind points.
 *
 * The **retrigger** channel is an SQS delay queue: the compute ingest enqueues a
 * delayed message (URL via env), and SQS delivers it back to ingest after the
 * interval to publish the `<id>/task`. The queue ARN is a typed output so compute
 * can bind it as the Lambda's event source.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";

export class AwsBroker extends pulumi.ComponentResource {
    readonly env: EnvMap;
    /** SQS delay-queue ARN — the compute ingest Lambda's retrigger event source. */
    readonly retriggerQueueArn: pulumi.Output<string>;

    constructor(name: string, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:broker:IotCore", name, {}, opts);

        // Retrigger delay queue. maxMessageDelay is SQS's 15-minute ceiling; the
        // per-message DelaySeconds (set by the ingest) is what actually applies.
        const retriggerQueue = new aws.sqs.Queue(`${name}-retrigger`, {
            delaySeconds: 0,
            messageRetentionSeconds: 1800,
            visibilityTimeoutSeconds: 60,
        }, { parent: this });
        this.retriggerQueueArn = retriggerQueue.arn;

        const thingType = new aws.iot.ThingType("controller-type", {
            name: "AirAlertController",
        }, { parent: this });
        const policy = new aws.iot.Policy("controller-policy", {
            name: "airalertcontrollerpolicy",
            policy: pulumi.jsonStringify({
                Version: "2012-10-17",
                Statement: [
                    { Effect: "Allow", Action: "iot:Connect", Resource: "*" },
                    {
                        Effect: "Allow",
                        Action: ["iot:Publish", "iot:Subscribe", "iot:Receive"],
                        Resource: "*",
                    },
                    {
                        Effect: "Allow",
                        Action: ["iot:GetThingShadow", "iot:UpdateThingShadow"],
                        Resource: "*",
                    },
                ],
            }),
        }, { parent: this });

        const endpoint = aws.iot.getEndpointOutput({ endpointType: "iot:Data-ATS" });
        this.env = {
            [ENV.IOT_THING_TYPE]: thingType.name,
            [ENV.IOT_POLICY_NAME]: policy.name,
            [ENV.DEVICE_MQTT_HOST]: endpoint.endpointAddress,
            [ENV.DEVICE_MQTT_PORT]: "8883",
            [ENV.DEVICE_MQTT_USE_TLS]: "true",
            [ENV.RETRIGGER_QUEUE_URL]: retriggerQueue.url,
        };
        this.registerOutputs({ env: this.env, retriggerQueueArn: this.retriggerQueueArn });
    }
}
