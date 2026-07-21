/**
 * Render the first-boot provisioning env for the rpi target (config-as-code).
 *
 * The generic image reads this file from its boot partition on first boot and
 * fetches the shared broker bootstrap from the cloud (see `../image`). It is
 * produced per **cloud instance**, not per device — every controller uses the
 * same file and self-registers.
 */
export interface ProvisionInput {
    /** Cloud base URL the device fetches `config.toml` from (…/config/bootstrap). */
    configUrl: string;
    /** Optional bearer token for the device-facing bootstrap endpoint. */
    token?: string;
}

/** Shell-quote a value for a POSIX `. env` file. */
function shellQuote(value: string): string {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
}

/** Build the `airalert-provision.env` contents. */
export function buildProvisionEnv(input: ProvisionInput): string {
    const lines = [
        "# AirAlert first-boot provisioning — drop on the FAT boot partition as",
        "# airalert-provision.env. The device fetches its shared broker-bootstrap",
        "# config.toml from AIRALERT_CONFIG_URL on first boot, then self-registers.",
        `AIRALERT_CONFIG_URL=${shellQuote(input.configUrl)}`,
    ];
    if (input.token) lines.push(`AIRALERT_BOOTSTRAP_TOKEN=${shellQuote(input.token)}`);
    return lines.join("\n") + "\n";
}
