import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type { BrokerResult, EnvMap } from "../../interfaces.ts";
import { buildEmqxConfig } from "./config/emqx.ts";
import { IMAGES } from "./stack.ts";

export interface EmqxArgs {
    network: docker.Network;
}

/** EMQX MQTT broker with PostgreSQL-backed authentication. */
export class EmqxComponent extends pulumi.ComponentResource {
    public readonly container: docker.Container;
    public readonly env: EnvMap;
    public readonly device: BrokerResult["device"];

    constructor(name: string, args: EmqxArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:docker:Emqx", name, {}, opts);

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

        this.container = new docker.Container(name, {
            name: "airalert-emqx",
            image: image.imageId,
            restart: "unless-stopped",
            networksAdvanced: [{ name: args.network.name, aliases: ["emqx"] }],
            uploads: [{ file: "/opt/emqx/etc/emqx.conf", content: emqxConf }],
            ports: [
                { internal: 1883, external: cfg.mqttPort },
                { internal: 18083, external: cfg.emqxDashboardPort },
            ],
        }, { parent: this });

        this.env = {
            MQTT_URL: "mqtt://emqx:1883",
            MQTT_USERNAME: cfg.mqttServiceUser,
            MQTT_PASSWORD: cfg.mqttServicePassword,
            // Shared registration credential (self-registration model).
            REGISTRATION_USERNAME: cfg.registrationUser,
            REGISTRATION_PASSWORD: cfg.registrationPassword,
        };
        this.device = {
            host: cfg.deviceMqttHost,
            port: cfg.mqttPort,
            useTls: cfg.deviceMqttUseTls,
        };

        this.registerOutputs({ env: this.env });
    }
}
