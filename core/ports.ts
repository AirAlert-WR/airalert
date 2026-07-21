import type {
    DataAirQuality,
    DataAirQualityStoredEntry,
    Device,
    Slot,
} from "@airalert/shared";

/**
 * Platform-neutral ports for the registration model.
 *
 * Physical **devices** self-register over MQTT; logical **slots** hold the
 * cloud-side settings and reference the assigned device. The handlers in
 * `core/handlers` depend only on this interface; each platform provides the
 * concrete adapter (Postgres for docker, DynamoDB for AWS).
 */
export interface Datastore {
    /** Idempotent schema/table bootstrap. */
    init(): Promise<void>;

    // --- Devices (physical, self-registered) ---
    /** Record an announce: upsert the device, mark it online, bump last-seen. */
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
    /** Assign a device to a slot (or clear it with `null`). False if the slot is absent. */
    assignDevice(slotId: string, deviceId: string | null): Promise<boolean>;
    /** The slot a device fills (used for the trigger interval), or null if unassigned. */
    slotForDevice(deviceId: string): Promise<Slot | null>;

    // --- Measurements (keyed by device) ---
    insertMeasurement(deviceId: string, data: Partial<DataAirQuality>): Promise<void>;
    queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]>;
}

/**
 * Backup/restore capability an adapter implements alongside {@link Datastore}
 * for the Admin CLI (portable instances). It adds only the operations the
 * runtime port lacks: a full, timestamp-preserving measurement dump, verbatim
 * (fidelity-preserving) restores, and a full wipe. Device/slot *reads* reuse
 * the {@link Datastore} methods.
 */
export interface BackupStore {
    /** Every measurement, timestamps preserved (unbounded {@link Datastore.queryMeasurements}). */
    exportMeasurements(): Promise<DataAirQualityStoredEntry[]>;
    /** Insert a device verbatim (id/target/lastSeen/online preserved, not "now/online"). */
    restoreDevice(device: Device): Promise<void>;
    /** Insert measurements verbatim (their original timestamps preserved). */
    restoreMeasurements(entries: DataAirQualityStoredEntry[]): Promise<void>;
    /** Remove all instance state: devices, slots and measurements (not broker credentials). */
    clearAll(): Promise<void>;
}
