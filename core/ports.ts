import type { DataAirQuality, DataAirQualityStoredEntry } from "@airalert/shared";

/**
 * Platform-neutral ports.
 *
 * The domain handlers (`core/handlers`) depend only on these interfaces. Each
 * platform provides concrete adapters (Postgres+MinIO for docker; DynamoDB+S3
 * for AWS; …) and a thin entrypoint that wires them to the handlers.
 */

/** A registered controller, as stored. */
export interface ControllerRecord {
    id: string;
    name: string;
    interval: number;
    configUrl: string;
}

/** Broker credential (sha256(salt || password), hex). */
export interface MqttCredential {
    username: string;
    salt: string;
    passwordHash: string;
    kind: "controller" | "service";
}

/** Everything needed to register a controller atomically. */
export interface CreateControllerInput {
    id: string;
    name: string;
    interval: number;
    configUrl: string;
    credential: MqttCredential;
}

/** Persistent store for controllers, credentials and measurements. */
export interface Datastore {
    /** Idempotent schema/table bootstrap. */
    init(): Promise<void>;

    listControllerIds(): Promise<string[]>;
    getController(id: string): Promise<ControllerRecord | null>;
    hasController(id: string): Promise<boolean>;
    createController(input: CreateControllerInput): Promise<void>;
    updateControllerSettings(
        id: string,
        settings: { name: string; interval: number },
    ): Promise<boolean>;
    deleteController(id: string): Promise<void>;

    insertMeasurement(controllerId: string, data: Partial<DataAirQuality>): Promise<void>;
    queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]>;
    getInterval(id: string): Promise<number | null>;

    /** Insert or update a broker credential (device or service account). */
    upsertCredential(cred: MqttCredential): Promise<void>;
}

/** Object storage for the per-session device config archives. */
export interface ObjectStore {
    /** Idempotent bucket/container + public-read bootstrap. */
    ensureReady(): Promise<void>;
    /** Store an archive and return its publicly reachable URL. */
    putConfigArchive(key: string, body: Uint8Array): Promise<string>;
    deleteObject(key: string): Promise<void>;
    /** Extract the object key from a URL produced by {@link putConfigArchive}. */
    keyFromUrl(url: string): string | null;
}

/** How a device reaches the broker — written into generated device configs. */
export interface DeviceMqttInfo {
    host: string;
    port: number;
    useTls: boolean;
}

/** The dependency bundle handlers operate on. */
export interface Services {
    datastore: Datastore;
    objectStore: ObjectStore;
    deviceMqtt: DeviceMqttInfo;
}
