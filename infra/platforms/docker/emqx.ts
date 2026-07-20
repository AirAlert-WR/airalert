import * as docker from "@pulumi/docker";
import type * as pulumi from "@pulumi/pulumi";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cfg, deployDir } from "../../config.ts";
import type { BrokerResult } from "../../interfaces.ts";

/** EMQX MQTT broker with PostgreSQL-backed authentication. */
export function createEmqx(network: docker.Network, dependsOn: pulumi.Resource[]): BrokerResult {
    const image = new docker.RemoteImage("emqx-image", {
        name: "emqx/emqx:5.8",
        keepLocally: true,
    });

    const emqxConf = readFileSync(resolve(deployDir, "emqx/emqx.conf"), "utf-8");

    const container = new docker.Container("emqx", {
        name: "airalert-emqx",
        image: image.imageId,
        restart: "unless-stopped",
        networksAdvanced: [{ name: network.name, aliases: ["emqx"] }],
        uploads: [{ file: "/opt/emqx/etc/emqx.conf", content: emqxConf }],
        ports: [
            { internal: 1883, external: cfg.mqttPort },
            { internal: 18083, external: cfg.emqxDashboardPort },
        ],
    }, { dependsOn });

    return {
        resources: [container],
        env: {
            MQTT_URL: "mqtt://emqx:1883",
            MQTT_USERNAME: cfg.mqttServiceUser,
            MQTT_PASSWORD: cfg.mqttServicePassword,
        },
        device: {
            host: cfg.deviceMqttHost,
            port: cfg.mqttPort,
            useTls: cfg.deviceMqttUseTls,
        },
    };
}
