import JSZip from "jszip";
import type { ControllerConfig } from "@airalert/shared";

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
 * Package a per-session device config archive: a `config.toml` (the shared
 * ControllerConfig shape) plus any extra files (e.g. certificates for the AWS
 * platform). Platform provisioners build the `mqtt` section; the controller
 * reads the result identically regardless of platform.
 */
export function buildConfigArchive(
    mqtt: ControllerConfig["mqtt"],
    extraFiles: Record<string, string | Uint8Array> = {},
): Promise<Uint8Array> {
    const zip = new JSZip();
    zip.file(
        "config.toml",
        encodeToml({ mqtt } as unknown as Record<string, Record<string, string | number | boolean>>),
    );
    for (const [path, content] of Object.entries(extraFiles)) {
        zip.file(path, content);
    }
    return zip.generateAsync({ type: "uint8array" });
}
