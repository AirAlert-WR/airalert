import * as docker from "@pulumi/docker";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cfg, deployDir } from "../config.ts";

/** EMQX MQTT broker with PostgreSQL-backed authentication. */
export function createEmqx(network: docker.Network, dependsOn: docker.Container[]) {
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
            { internal: 1883, external: cfg.mqttPort }, // MQTT
            { internal: 18083, external: cfg.emqxDashboardPort }, // dashboard
        ],
    }, { dependsOn });

    return { container, image };
}
