import * as pulumi from "@pulumi/pulumi";
import { buildProvisionEnv } from "./provision.ts";

/**
 * Cloud-side preparation for the **rpi** target.
 *
 * In the registration model an image is generic, so prep does not publish a
 * per-device artifact — it renders the single, per-instance provisioning env
 * (config URL + optional bootstrap token) that points every device at this
 * cloud instance. Wire it in the platform program with the deployed API URL:
 *
 * ```ts
 * const prep = new RpiPrep("rpi", { apiUrl: compute.apiUrl });
 * export const rpiProvisionEnv = prep.provisionEnv; // `pulumi stack output`
 * ```
 *
 * Being config-as-code (no cloud resources of its own), it works on every
 * platform — the provisioning env is derived purely from the API URL.
 */
export interface RpiPrepArgs {
    /** The deployed cloud API base URL (from the platform's compute output). */
    apiUrl: pulumi.Input<string>;
    /** Optional bearer token baked into the provisioning env. */
    bootstrapToken?: pulumi.Input<string>;
}

export class RpiPrep extends pulumi.ComponentResource {
    /** Contents of `airalert-provision.env` for this instance. */
    public readonly provisionEnv: pulumi.Output<string>;

    constructor(name: string, args: RpiPrepArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:controller:RpiPrep", name, {}, opts);

        this.provisionEnv = pulumi
            .all([args.apiUrl, args.bootstrapToken])
            .apply(([url, token]) => buildProvisionEnv({ configUrl: url, token: token || undefined }));

        this.registerOutputs({ provisionEnv: this.provisionEnv });
    }
}
