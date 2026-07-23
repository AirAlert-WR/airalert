/**
 * broker · docker deploy — EMQX with PostgreSQL-backed auth (ComponentResource).
 *
 * Reads the `mqtt_credentials` table the compute worker seeds into Postgres, so
 * it must start after the datastore — `stack.ts` passes the datastore component
 * as this component's `dependsOn` (a runtime dependency Pulumi can't infer).
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";
import { buildEmqxConfig } from "./emqx_config.ts";

export interface DockerBrokerArgs {
    network: pulumi.Input<string>;
    /** EMQX image ref (collection SSOT). */
    image: string;
    /** Shared Postgres credentials (EMQX reads the mqtt_credentials table; the password is a secret). */
    pgUser: string;
    pgPassword: pulumi.Input<string>;
    pgDb: string;
    /** Host-published ports. */
    mqttPort: number;
    emqxDashboardPort: number;
    /** MQTT service account for the ingest worker (password is a secret). */
    mqttServiceUser: string;
    mqttServicePassword: pulumi.Input<string>;
    /** Shared device registration credential (password is a secret). */
    registrationUser: string;
    registrationPassword: pulumi.Input<string>;
    /** How a controller outside docker reaches the broker. */
    deviceMqttHost: string;
    deviceMqttUseTls: boolean;
}

export class DockerBroker extends pulumi.ComponentResource {
    readonly env: EnvMap;

    constructor(name: string, args: DockerBrokerArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:broker:Emqx", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: args.image,
            keepLocally: true,
        }, { parent: this });

        // The pg password is a secret; build the EMQX config from it via apply so
        // the uploaded file content stays a secret Output (masked in state/preview).
        const emqxConf = pulumi.output(args.pgPassword).apply((pgPassword) =>
            buildEmqxConfig({
                pgHost: "postgres",
                pgPort: 5432,
                pgDatabase: args.pgDb,
                pgUser: args.pgUser,
                pgPassword,
            })
        );

        new docker.Container(name, {
            name: "airalert-emqx",
            image: image.imageId,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network, aliases: ["emqx"] }],
            uploads: [{ file: "/opt/emqx/etc/emqx.conf", content: emqxConf }],
            ports: [
                { internal: 1883, external: args.mqttPort },
                { internal: 18083, external: args.emqxDashboardPort },
            ],
        }, { parent: this });

        this.env = {
            [ENV.MQTT_URL]: "mqtt://emqx:1883",
            [ENV.MQTT_USERNAME]: args.mqttServiceUser,
            [ENV.MQTT_PASSWORD]: args.mqttServicePassword,
            [ENV.REGISTRATION_USERNAME]: args.registrationUser,
            [ENV.REGISTRATION_PASSWORD]: args.registrationPassword,
            [ENV.DEVICE_MQTT_HOST]: args.deviceMqttHost,
            [ENV.DEVICE_MQTT_PORT]: String(args.mqttPort),
            [ENV.DEVICE_MQTT_USE_TLS]: String(args.deviceMqttUseTls),
        };
        this.registerOutputs({ env: this.env });
    }
}
