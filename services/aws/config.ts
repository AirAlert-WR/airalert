/** Runtime configuration for the AWS Lambda entrypoints (from the environment). */

function env(key: string, fallback?: string): string {
    const v = globalThis.process?.env?.[key] ?? fallback;
    if (v === undefined) throw new Error(`Missing required environment variable: ${key}`);
    return v;
}

export const awsConfig = {
    region: env("AWS_REGION", "eu-central-1"),
    controllersTable: env("CONTROLLERS_TABLE", "AirAlertControllers"),
    measurementsTable: env("MEASUREMENTS_TABLE", "AirAlertMeasurements"),
    bucket: env("S3_BUCKET", "airalert-config"),
    /** IoT thing type + policy the provisioner attaches to new devices. */
    iotThingType: env("IOT_THING_TYPE", "AirAlertController"),
    iotPolicyName: env("IOT_POLICY_NAME", "airalertcontrollerpolicy"),
    /** MQTT port devices use to reach IoT Core (mutual-TLS). */
    deviceMqttPort: Number.parseInt(env("DEVICE_MQTT_PORT", "8883"), 10),
};
