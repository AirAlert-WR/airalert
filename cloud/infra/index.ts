import * as docker from "@pulumi/docker";
import { cfg } from "./config.ts";
import { createPostgres } from "./components/postgres.ts";
import { createMinio } from "./components/minio.ts";
import { createEmqx } from "./components/emqx.ts";
import { createKeycloak } from "./components/keycloak.ts";
import { createService } from "./components/service.ts";

/**
 * AirAlert provider-neutral stack. The topology mirrors
 * `cloud/deploy/docker-compose.yml` exactly, deployed as first-class Pulumi
 * resources against any Docker host.
 */

const network = new docker.Network("airalert-net", { name: "airalert" });

const postgres = createPostgres(network);
const minio = createMinio(network);
const emqx = createEmqx(network, [postgres.container]);
const keycloak = createKeycloak(network);

// --- API service ---
const api = createService("api", network, {
    dockerfile: "cloud/services/api/Dockerfile",
    alias: "api",
    dependsOn: [postgres.container, minio.container],
    ports: [{ internal: 8000, external: cfg.apiPort }],
    envs: [
        `DATABASE_URL=postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        `S3_ENDPOINT=http://minio:9000`,
        `S3_PUBLIC_ENDPOINT=${cfg.s3PublicEndpoint}`,
        `S3_BUCKET=${cfg.bucket}`,
        `S3_ACCESS_KEY_ID=${cfg.minioUser}`,
        `S3_SECRET_ACCESS_KEY=${cfg.minioPassword}`,
        `S3_FORCE_PATH_STYLE=true`,
        `DEVICE_MQTT_HOST=${cfg.deviceMqttHost}`,
        `DEVICE_MQTT_PORT=${cfg.mqttPort}`,
        `DEVICE_MQTT_USE_TLS=${cfg.deviceMqttUseTls}`,
        `AUTH_ENABLED=${cfg.authEnabled}`,
        `OIDC_ISSUER=http://keycloak:8080/realms/airalert`,
        `PORT=8000`,
    ],
});

// --- Ingest worker ---
const ingest = createService("ingest", network, {
    dockerfile: "cloud/services/ingest/Dockerfile",
    alias: "ingest",
    dependsOn: [postgres.container, emqx.container],
    envs: [
        `DATABASE_URL=postgres://${cfg.pgUser}:${cfg.pgPassword}@postgres:5432/${cfg.pgDb}`,
        `MQTT_URL=mqtt://emqx:1883`,
        `MQTT_USERNAME=${cfg.mqttServiceUser}`,
        `MQTT_PASSWORD=${cfg.mqttServicePassword}`,
    ],
});

// --- Outputs ---
export const apiUrl = `http://localhost:${cfg.apiPort}`;
export const keycloakUrl = `http://localhost:${cfg.keycloakPort}`;
export const minioConsoleUrl = `http://localhost:${cfg.minioConsolePort}`;
export const emqxDashboardUrl = `http://localhost:${cfg.emqxDashboardPort}`;
export const mqttEndpoint = `mqtt://localhost:${cfg.mqttPort}`;
export const containers = {
    postgres: postgres.container.name,
    minio: minio.container.name,
    emqx: emqx.container.name,
    keycloak: keycloak.container.name,
    api: api.container.name,
    ingest: ingest.container.name,
};
