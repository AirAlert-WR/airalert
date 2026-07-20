import * as docker from "@pulumi/docker";
import * as pulumi from "@pulumi/pulumi";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cfg, deployDir } from "../../config.ts";
import type { BrokerResult, EnvMap } from "../../interfaces.ts";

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
            name: "emqx/emqx:5.8",
            keepLocally: true,
        }, { parent: this });

        const emqxConf = readFileSync(resolve(deployDir, "emqx/emqx.conf"), "utf-8");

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
        };
        this.device = {
            host: cfg.deviceMqttHost,
            port: cfg.mqttPort,
            useTls: cfg.deviceMqttUseTls,
        };

        this.registerOutputs({ env: this.env });
    }
}
