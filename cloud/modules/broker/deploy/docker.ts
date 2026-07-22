/**
 * broker · docker deploy — EMQX with PostgreSQL-backed auth (ComponentResource).
 *
 * Reads the `mqtt_credentials` table the compute worker seeds into Postgres, so
 * it must start after the datastore — `stack.ts` passes the datastore component
 * as this component's `dependsOn` (a runtime dependency Pulumi can't infer).
 */
import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg, type EnvMap, IMAGES } from "../../config.ts";
import { ENV } from "../module.ts";
import { buildEmqxConfig } from "./emqx_config.ts";

export interface DockerBrokerArgs {
    network: pulumi.Input<string>;
}

export class DockerBroker extends pulumi.ComponentResource {
    readonly env: EnvMap;

    constructor(name: string, args: DockerBrokerArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:broker:Emqx", name, {}, opts);

        const image = new docker.RemoteImage(`${name}-image`, {
            name: IMAGES.emqx,
            keepLocally: true,
        }, { parent: this });

        const emqxConf = buildEmqxConfig({
            pgHost: "postgres",
            pgPort: 5432,
            pgDatabase: cfg.pgDb,
            pgUser: cfg.pgUser,
            pgPassword: cfg.pgPassword,
        });

        new docker.Container(name, {
            name: "airalert-emqx",
            image: image.imageId,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network, aliases: ["emqx"] }],
            uploads: [{ file: "/opt/emqx/etc/emqx.conf", content: emqxConf }],
            ports: [
                { internal: 1883, external: cfg.mqttPort },
                { internal: 18083, external: cfg.emqxDashboardPort },
            ],
        }, { parent: this });

        this.env = {
            [ENV.MQTT_URL]: "mqtt://emqx:1883",
            [ENV.MQTT_USERNAME]: cfg.mqttServiceUser,
            [ENV.MQTT_PASSWORD]: cfg.mqttServicePassword,
            [ENV.REGISTRATION_USERNAME]: cfg.registrationUser,
            [ENV.REGISTRATION_PASSWORD]: cfg.registrationPassword,
            [ENV.DEVICE_MQTT_HOST]: cfg.deviceMqttHost,
            [ENV.DEVICE_MQTT_PORT]: String(cfg.mqttPort),
            [ENV.DEVICE_MQTT_USE_TLS]: String(cfg.deviceMqttUseTls),
        };
        this.registerOutputs({ env: this.env });
    }
}
