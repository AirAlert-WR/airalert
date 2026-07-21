/** Runtime configuration for the AWS Lambda entrypoints (from the environment). */

function env(key: string, fallback?: string): string {
    const v = globalThis.process?.env?.[key] ?? fallback;
    if (v === undefined) throw new Error(`Missing required environment variable: ${key}`);
    return v;
}

export const awsConfig = {
    region: env("AWS_REGION", "eu-central-1"),
    devicesTable: env("DEVICES_TABLE", "AirAlertDevices"),
    slotsTable: env("SLOTS_TABLE", "AirAlertSlots"),
    measurementsTable: env("MEASUREMENTS_TABLE", "AirAlertMeasurements"),
};
