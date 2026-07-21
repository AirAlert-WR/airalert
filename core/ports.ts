import type { DataAirQuality, DataAirQualityStoredEntry } from "@airalert/shared";

/**
 * Platform-neutral ports.
 *
 * The domain handlers (`core/handlers`) depend only on these interfaces. Each
 * platform provides concrete adapters (Postgres+MinIO+FusionAuth for docker;
 * DynamoDB+S3+Cognito+IoT Core for AWS) and a thin entrypoint that wires them
 * to the handlers.
 */

/** A registered controller, as stored. */
export interface ControllerRecord {
    id: string;
    name: string;
    interval: number;
    configUrl: string;
}

/** Everything needed to persist a new controller's metadata. */
export interface CreateControllerInput {
    id: string;
    name: string;
    interval: number;
    configUrl: string;
}

/** Persistent store for controller metadata and measurements. */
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

/**
 * Provisions (and revokes) a device's broker access, and produces the
 * downloadable `config.toml` archive it connects with.
 *
 * This is where the platforms genuinely diverge: docker issues a
 * username/password credential (EMQX authenticates it against Postgres); AWS
 * creates an IoT thing + X.509 certificate. Both return a config archive the
 * controller reads the same way.
 */
export interface ProvisionResult {
    /** The ZIP archive bytes to upload + hand to the device. */
    configArchive: Uint8Array;
}
export interface DeviceProvisioner {
    provision(controllerId: string): Promise<ProvisionResult>;
    deprovision(controllerId: string): Promise<void>;
}

/** The dependency bundle handlers operate on. */
export interface Services {
    datastore: Datastore;
    objectStore: ObjectStore;
    provisioner: DeviceProvisioner;
}
