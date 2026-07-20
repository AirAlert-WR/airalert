import JSZip from "jszip";
import type { ControllerConfig } from "@airalert/shared";
import { deviceMqttConfig } from "../../common/config.ts";

/** Serialize a TOML scalar value. */
function tomlValue(value: string | number | boolean): string {
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return String(value);
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Encode one-level sections (tables of scalar key/values) as TOML. */
function encodeToml(sections: Record<string, Record<string, string | number | boolean>>): string {
    let out = "";
    for (const [section, values] of Object.entries(sections)) {
        out += `[${section}]\n`;
        for (const [key, value] of Object.entries(values)) {
            out += `${key} = ${tomlValue(value)}\n`;
        }
        out += "\n";
    }
    return out;
}

/**
 * Build the `config.toml` a controller uses to reach the broker. In the simple
 * (username/password) path no certificates are needed; the cert paths are still
 * written with conventional defaults so the file matches the controller's
 * expected `[mqtt]` table (the shared ControllerConfig shape).
 */
export function buildDeviceConfigToml(
    controllerId: string,
    username: string,
    password: string,
): string {
    const config: ControllerConfig = {
        mqtt: {
            username,
            password,
            path_RootCA: "certs/rootCA.pem",
            path_Certificate: "certs/certificate.pem.crt",
            path_PrivateKey: "certs/private.pem.key",
            use_tls: deviceMqttConfig.useTls,
            host: deviceMqttConfig.host,
            port: deviceMqttConfig.port,
            id: controllerId,
        },
    };
    return encodeToml(config as unknown as Record<string, Record<string, string | number | boolean>>);
}

/** Package the per-session device config into a downloadable ZIP archive. */
export async function buildConfigArchive(
    controllerId: string,
    username: string,
    password: string,
): Promise<Uint8Array> {
    const zip = new JSZip();
    zip.file("config.toml", buildDeviceConfigToml(controllerId, username, password));
    return await zip.generateAsync({ type: "uint8array" });
}
