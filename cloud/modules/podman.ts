/**
 * Config-as-code description of the containerised docker/**Podman** stack.
 *
 * The single declarative description of the services the docker platform runs
 * (Postgres, EMQX, FusionAuth, api, ingest). The NixOS module generator
 * (`nix/_helpers/generate-stack.ts`) renders this descriptor into a
 * `virtualisation.oci-containers` attrset — so a NixOS host can embed the exact
 * stack the Pulumi docker deploy otherwise produces (Docker → Podman).
 *
 * It reads plain env vars (defaults mirror `modules/config.ts`) and pulls image
 * tags + kickstart from the Pulumi-free SSOT (`modules/images.ts`), so it stays
 * free of the Pulumi runtime and can be evaluated standalone by the generator.
 * The NixOS deployment is configured via these env vars / module options, not
 * via `pulumi config`.
 */
import { IMAGES } from "./images.ts";

const str = (key: string, fallback: string): string => process.env[key] ?? fallback;
const num = (key: string, fallback: number): number => {
    const v = process.env[key];
    return v ? Number.parseInt(v, 10) : fallback;
};
const bool = (key: string, fallback: boolean): boolean => {
    const v = process.env[key];
    return v === undefined ? fallback : ["1", "true", "yes", "on"].includes(v.toLowerCase());
};

/** A single container in the Podman stack. */
export interface PodmanService {
    image: string;
    /** Host→container port publishings. */
    ports?: { host: number; container: number }[];
    environment?: Record<string, string>;
    /** Named volumes or host binds ("name-or-path:/container/path[:opts]"). */
    volumes?: string[];
    /** Generated config files mounted read-only (from the module's config dir). */
    configFiles?: { file: string; path: string }[];
    /** Other services this one starts after. */
    dependsOn?: string[];
    cmd?: string[];
}

// --- Values (env-or-default; defaults mirror modules/config.ts) ---
const pgUser = str("PG_USER", "airalert");
const pgPassword = str("PG_PASSWORD", "airalert");
const pgDb = str("PG_DB", "airalert");
const dbUrl = `postgres://${pgUser}:${pgPassword}@postgres:5432/${pgDb}`;

const brokerEnv: Record<string, string> = {
    MQTT_URL: "mqtt://emqx:1883",
    MQTT_USERNAME: str("MQTT_SERVICE_USER", "airalert-service"),
    MQTT_PASSWORD: str("MQTT_SERVICE_PASSWORD", "airalert-service-secret"),
    REGISTRATION_USERNAME: str("REGISTRATION_USER", "airalert-device"),
    REGISTRATION_PASSWORD: str("REGISTRATION_PASSWORD", "airalert-device-secret"),
};

const mqttPort = num("MQTT_PORT", 1883);
const emqxDashPort = num("EMQX_DASHBOARD_PORT", 18083);
const authPort = num("AUTH_PORT", 9011);
const apiPort = num("API_PORT", 8000);

/** The container stack, keyed by service name (== oci-containers container name). */
export const podmanStack: Record<string, PodmanService> = {
    postgres: {
        image: IMAGES.postgres,
        environment: { POSTGRES_USER: pgUser, POSTGRES_PASSWORD: pgPassword, POSTGRES_DB: pgDb },
        volumes: ["airalert-pgdata:/var/lib/postgresql/data"],
        configFiles: [{ file: "00-fusionauth-db.sql", path: "/docker-entrypoint-initdb.d/00-fusionauth-db.sql" }],
        ports: [{ host: 5432, container: 5432 }],
    },
    emqx: {
        image: IMAGES.emqx,
        configFiles: [{ file: "emqx.conf", path: "/opt/emqx/etc/emqx.conf" }],
        ports: [
            { host: mqttPort, container: 1883 },
            { host: emqxDashPort, container: 18083 },
        ],
        dependsOn: ["postgres"],
    },
    fusionauth: {
        image: IMAGES.fusionauth,
        environment: {
            DATABASE_URL: "jdbc:postgresql://postgres:5432/fusionauth",
            DATABASE_ROOT_USERNAME: pgUser,
            DATABASE_ROOT_PASSWORD: pgPassword,
            DATABASE_USERNAME: pgUser,
            DATABASE_PASSWORD: pgPassword,
            FUSIONAUTH_APP_MEMORY: "512M",
            FUSIONAUTH_APP_RUNTIME_MODE: "development",
            FUSIONAUTH_APP_URL: "http://fusionauth:9011",
            SEARCH_TYPE: "database",
            FUSIONAUTH_APP_KICKSTART_FILE: "/usr/local/fusionauth/kickstart/kickstart.json",
        },
        configFiles: [{ file: "kickstart.json", path: "/usr/local/fusionauth/kickstart/kickstart.json" }],
        ports: [{ host: authPort, container: 9011 }],
        dependsOn: ["postgres"],
    },
    api: {
        image: IMAGES.api,
        environment: {
            DATABASE_URL: dbUrl,
            ...brokerEnv,
            OIDC_ISSUER: "http://fusionauth:9011",
            AUTH_ENABLED: String(bool("AUTH_ENABLED", true)),
            BOOTSTRAP_TOKEN: str("BOOTSTRAP_TOKEN", "airalert-bootstrap"),
            DEVICE_MQTT_HOST: str("DEVICE_MQTT_HOST", "localhost"),
            DEVICE_MQTT_PORT: String(mqttPort),
            DEVICE_MQTT_USE_TLS: String(bool("DEVICE_MQTT_USE_TLS", false)),
            PORT: "8000",
        },
        ports: [{ host: apiPort, container: 8000 }],
        dependsOn: ["postgres", "emqx", "fusionauth"],
    },
    ingest: {
        image: IMAGES.ingest,
        environment: { DATABASE_URL: dbUrl, ...brokerEnv },
        dependsOn: ["postgres", "emqx"],
    },
};
