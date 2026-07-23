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
 *
 * **Secrets (Grundgesetz G4):** secret values never appear in the rendered
 * `environment` — and thus never in the generated Nix artifact / Nix store. Each
 * service declares only *secret slots* (`secretEnv`; the dev sample values come
 * from {@link SECRET_ENV_SAMPLE}); the instance supplies the values at runtime through an
 * `environmentFiles` reference (a path the NixOS module wires from
 * sops-nix/agenix, see `secretsFile`). The dev defaults below exist only to
 * generate an explicitly dev-marked sample env file — they are the same public
 * placeholders already in `config.ts`, and they never enter a deploy artifact.
 */
import { IMAGES } from "./images.ts";
import { secretSlot } from "./descriptor.ts";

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
    /** Non-secret env only — safe to render into the Nix store (G4). */
    environment?: Record<string, string>;
    /**
     * Secret env **slots** this service consumes (names only). Their values are
     * delivered at runtime via `environmentFiles`, never rendered here.
     */
    secretEnv?: string[];
    /** Named volumes or host binds ("name-or-path:/container/path[:opts]"). */
    volumes?: string[];
    /** Generated config files mounted read-only (from the module's config dir). */
    configFiles?: { file: string; path: string }[];
    /** Other services this one starts after. */
    dependsOn?: string[];
    cmd?: string[];
}

// --- Non-secret values (env-or-default; defaults mirror modules/config.ts) ---
const pgUser = str("PG_USER", "airalert");
const pgDb = str("PG_DB", "airalert");

const mqttPort = num("MQTT_PORT", 1883);
const emqxDashPort = num("EMQX_DASHBOARD_PORT", 18083);
const authPort = num("AUTH_PORT", 9011);
const apiPort = num("API_PORT", 8000);

/** Non-secret broker bind points shared by api + ingest. */
const brokerPublicEnv: Record<string, string> = {
    MQTT_URL: "mqtt://emqx:1883",
    MQTT_USERNAME: str("MQTT_SERVICE_USER", "airalert-service"),
    REGISTRATION_USERNAME: str("REGISTRATION_USER", "airalert-device"),
};

/** Secret slots api + ingest consume (Postgres URL, broker passwords). */
const brokerSecretEnv = ["DATABASE_URL", "MQTT_PASSWORD", "REGISTRATION_PASSWORD"];

/**
 * The **env-level** secret sample: every secret env key the containers consume,
 * mapped to the dev-only default from the single secret catalogue
 * (`descriptor.ts` `SECRET_SLOTS` — one source, G2). No value here reaches the
 * generated stack; only the dev-marked sample env-file the generator writes.
 * Several env keys share one conceptual slot (the Postgres password appears as
 * POSTGRES_PASSWORD / DATABASE_*_PASSWORD and inside DATABASE_URL).
 */
export interface SecretEnvSample {
    key: string;
    purpose: string;
    /** Dev-only placeholder (public; from the catalogue). Never a deploy artifact. */
    dev: string;
}
const pgDev = secretSlot("pgPassword").dev;
export const SECRET_ENV_SAMPLE: readonly SecretEnvSample[] = [
    { key: "POSTGRES_PASSWORD", purpose: "Postgres superuser password", dev: pgDev },
    { key: "DATABASE_ROOT_PASSWORD", purpose: "FusionAuth DB root password (== Postgres)", dev: pgDev },
    { key: "DATABASE_PASSWORD", purpose: "FusionAuth DB user password (== Postgres)", dev: pgDev },
    {
        key: "DATABASE_URL",
        purpose: "Postgres connection URL for api + ingest (embeds the password)",
        dev: `postgres://${pgUser}:${pgDev}@postgres:5432/${pgDb}`,
    },
    { key: "MQTT_PASSWORD", purpose: "MQTT service-account password (ingest worker)", dev: secretSlot("mqttServicePassword").dev },
    { key: "REGISTRATION_PASSWORD", purpose: "Shared device registration password", dev: secretSlot("registrationPassword").dev },
    { key: "BOOTSTRAP_TOKEN", purpose: "Device /config/bootstrap fetch token", dev: secretSlot("bootstrapToken").dev },
];

/** The container stack, keyed by service name (== oci-containers container name). */
export const podmanStack: Record<string, PodmanService> = {
    postgres: {
        image: IMAGES.postgres,
        environment: { POSTGRES_USER: pgUser, POSTGRES_DB: pgDb },
        secretEnv: ["POSTGRES_PASSWORD"],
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
            DATABASE_USERNAME: pgUser,
            FUSIONAUTH_APP_MEMORY: "512M",
            FUSIONAUTH_APP_RUNTIME_MODE: "development",
            FUSIONAUTH_APP_URL: "http://fusionauth:9011",
            SEARCH_TYPE: "database",
            FUSIONAUTH_APP_KICKSTART_FILE: "/usr/local/fusionauth/kickstart/kickstart.json",
        },
        secretEnv: ["DATABASE_ROOT_PASSWORD", "DATABASE_PASSWORD"],
        configFiles: [{ file: "kickstart.json", path: "/usr/local/fusionauth/kickstart/kickstart.json" }],
        ports: [{ host: authPort, container: 9011 }],
        dependsOn: ["postgres"],
    },
    api: {
        image: IMAGES.api,
        environment: {
            ...brokerPublicEnv,
            OIDC_ISSUER: "http://fusionauth:9011",
            AUTH_ENABLED: String(bool("AUTH_ENABLED", true)),
            DEVICE_MQTT_HOST: str("DEVICE_MQTT_HOST", "localhost"),
            DEVICE_MQTT_PORT: String(mqttPort),
            DEVICE_MQTT_USE_TLS: String(bool("DEVICE_MQTT_USE_TLS", false)),
            PORT: "8000",
        },
        secretEnv: [...brokerSecretEnv, "BOOTSTRAP_TOKEN"],
        ports: [{ host: apiPort, container: 8000 }],
        dependsOn: ["postgres", "emqx", "fusionauth"],
    },
    ingest: {
        image: IMAGES.ingest,
        environment: { ...brokerPublicEnv },
        secretEnv: brokerSecretEnv,
        dependsOn: ["postgres", "emqx"],
    },
};
