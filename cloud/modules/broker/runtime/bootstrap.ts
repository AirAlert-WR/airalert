import { deviceMqtt, registrationConfig } from "./config.ts";

/**
 * Build the shared **broker bootstrap** `config.toml` every device downloads.
 *
 * It contains only how to reach the broker and the shared registration
 * credential — no device id (the device self-assigns one) and no per-device
 * secrets. The device connects, announces, and waits to be assigned a slot.
 */
function tomlValue(value: string | number | boolean): string {
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return String(value);
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function buildBootstrapToml(): string {
    const mqtt: Record<string, string | number | boolean> = {
        username: registrationConfig.username,
        password: registrationConfig.password,
        path_RootCA: "certs/rootCA.pem",
        path_Certificate: "certs/certificate.pem.crt",
        path_PrivateKey: "certs/private.pem.key",
        use_tls: deviceMqtt.useTls,
        host: deviceMqtt.host,
        port: deviceMqtt.port,
    };
    let out = "[mqtt]\n";
    for (const [k, v] of Object.entries(mqtt)) out += `${k} = ${tomlValue(v)}\n`;
    return out;
}
