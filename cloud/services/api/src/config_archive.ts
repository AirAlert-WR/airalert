import JSZip from "jszip";
import type { ControllerConfig } from "@airalert/shared";
import { deviceMqttConfig } from "../../common/config.ts";

/** Encode a one-level INI (sections of scalar key/values) — matches the
 * controller's `[mqtt]` config format. */
function encodeIni(sections: Record<string, Record<string, string | number | boolean>>): string {
    let out = "";
    for (const [section, values] of Object.entries(sections)) {
        out += `[${section}]\n`;
        for (const [key, value] of Object.entries(values)) {
            out += `${key}=${String(value)}\n`;
        }
        out += "\n";
    }
    return out;
}

/**
 * Build the `config.ini` a controller uses to reach the broker. In the simple
 * (username/password) path no certificates are needed; the cert paths are still
 * written with conventional defaults so the file matches the controller's
 * expected `[mqtt]` section.
 */
export function buildDeviceConfigIni(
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
    return encodeIni(config as unknown as Record<string, Record<string, string | number | boolean>>);
}

/** Package the device config into a ZIP archive (returned as bytes). */
export async function buildConfigArchive(
    controllerId: string,
    username: string,
    password: string,
): Promise<Uint8Array> {
    const zip = new JSZip();
    zip.file("config.ini", buildDeviceConfigIni(controllerId, username, password));
    return await zip.generateAsync({ type: "uint8array" });
}
