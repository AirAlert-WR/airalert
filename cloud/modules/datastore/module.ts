/**
 * datastore module — neutral contract.
 *
 * Holds the runtime **port** (what handlers call), the **env keys** (bind points
 * both deploy and runtime agree on), and the **descriptor** (default platform +
 * which platforms have an implementation). Zero framework deps — imported by the
 * domain handlers, the runtime adapters, and the deploy components alike.
 *
 * Physical **devices** self-register over MQTT; logical **slots** hold the
 * cloud-side settings. Concrete adapters: Postgres (docker), DynamoDB (aws).
 */
import type { DataAirQuality, DataAirQualityStoredEntry, Device, Slot } from "@airalert/shared";
import { DEFAULT_PLATFORM, type Platform } from "@airalert/shared/targets.ts";

export interface Datastore {
    /** Idempotent schema/table bootstrap. */
    init(): Promise<void>;

    // --- Devices (physical, self-registered) ---
    upsertDevice(input: { deviceId: string; target?: string }): Promise<void>;
    setDeviceStatus(deviceId: string, online: boolean): Promise<void>;
    listDevices(): Promise<Device[]>;
    getDevice(deviceId: string): Promise<Device | null>;

    // --- Slots (logical configuration) ---
    listSlots(): Promise<Slot[]>;
    getSlot(slotId: string): Promise<Slot | null>;
    createSlot(input: { id: string; name: string; interval: number }): Promise<void>;
    updateSlotSettings(slotId: string, settings: { name: string; interval: number }): Promise<boolean>;
    deleteSlot(slotId: string): Promise<void>;
    assignDevice(slotId: string, deviceId: string | null): Promise<boolean>;
    slotForDevice(deviceId: string): Promise<Slot | null>;

    // --- Measurements (keyed by device) ---
    insertMeasurement(deviceId: string, data: Partial<DataAirQuality>): Promise<void>;
    queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]>;
}

/**
 * Backup/restore capability an adapter implements alongside {@link Datastore}
 * for the Admin CLI (portable instances).
 */
export interface BackupStore {
    exportMeasurements(): Promise<DataAirQualityStoredEntry[]>;
    restoreDevice(device: Device): Promise<void>;
    restoreMeasurements(entries: DataAirQualityStoredEntry[]): Promise<void>;
    clearAll(): Promise<void>;
}

/** Env keys this module's deploy sets and its runtime adapters read (bind points). */
export const ENV = {
    /** docker (Postgres): full connection URL. */
    DATABASE_URL: "DATABASE_URL",
    /** aws (DynamoDB): table names. */
    DEVICES_TABLE: "DEVICES_TABLE",
    SLOTS_TABLE: "SLOTS_TABLE",
    MEASUREMENTS_TABLE: "MEASUREMENTS_TABLE",
} as const;

export const descriptor = {
    name: "datastore",
    default: DEFAULT_PLATFORM,
    platforms: ["docker", "aws"] satisfies Platform[],
    provides: ["deploy", "port"] as const,
};
