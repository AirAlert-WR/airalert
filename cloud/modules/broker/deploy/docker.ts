/**
 * broker · docker deploy — EMQX with PostgreSQL-backed auth.
 *
 * Depends on the datastore (Postgres) being up: EMQX reads the `mqtt_credentials`
 * table the compute worker seeds. `stack.ts` passes the datastore's resources as
 * `ctx.dependsOn`.
 */
import * as docker from "@pulumi/docker";
import { cfg, IMAGES } from "../../config.ts";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";
import { buildEmqxConfig } from "./emqx_config.ts";

export const deploy: Deploy = (ctx): DeployResult => {
    const image = new docker.RemoteImage("emqx-image", {
        name: IMAGES.emqx,
        keepLocally: true,
    });

    const emqxConf = buildEmqxConfig({
        pgHost: "postgres",
        pgPort: 5432,
        pgDatabase: cfg.pgDb,
        pgUser: cfg.pgUser,
        pgPassword: cfg.pgPassword,
    });

    const container = new docker.Container("emqx", {
        name: "airalert-emqx",
        image: image.imageId,
        restart: "unless-stopped",
        networksAdvanced: [{ name: ctx.docker!.networkName, aliases: ["emqx"] }],
        uploads: [{ file: "/opt/emqx/etc/emqx.conf", content: emqxConf }],
        ports: [
            { internal: 1883, external: cfg.mqttPort },
            { internal: 18083, external: cfg.emqxDashboardPort },
        ],
    }, { dependsOn: ctx.dependsOn });

    return {
        env: {
            [ENV.MQTT_URL]: "mqtt://emqx:1883",
            [ENV.MQTT_USERNAME]: cfg.mqttServiceUser,
            [ENV.MQTT_PASSWORD]: cfg.mqttServicePassword,
            [ENV.REGISTRATION_USERNAME]: cfg.registrationUser,
            [ENV.REGISTRATION_PASSWORD]: cfg.registrationPassword,
            [ENV.DEVICE_MQTT_HOST]: cfg.deviceMqttHost,
            [ENV.DEVICE_MQTT_PORT]: String(cfg.mqttPort),
            [ENV.DEVICE_MQTT_USE_TLS]: String(cfg.deviceMqttUseTls),
        },
        resources: [container],
    };
};
