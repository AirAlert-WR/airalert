/**
 * broker · aws deploy — AWS IoT Core.
 *
 * A thing type + a permissive device policy; devices connect over mutual TLS on
 * 8883. The IoT endpoint is discovered at deploy time and handed to the device
 * bootstrap via the `DEVICE_MQTT_*` bind points.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";

export const deploy: Deploy = (): DeployResult => {
    const thingType = new aws.iot.ThingType("controller-type", { name: "AirAlertController" });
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
    });

    const endpoint = aws.iot.getEndpointOutput({ endpointType: "iot:Data-ATS" });
    return {
        env: {
            [ENV.IOT_THING_TYPE]: thingType.name,
            [ENV.IOT_POLICY_NAME]: policy.name,
            [ENV.DEVICE_MQTT_HOST]: endpoint.endpointAddress,
            [ENV.DEVICE_MQTT_PORT]: "8883",
            [ENV.DEVICE_MQTT_USE_TLS]: "true",
        },
        resources: [thingType, policy],
    };
};
