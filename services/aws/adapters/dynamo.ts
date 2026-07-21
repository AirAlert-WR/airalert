import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    BatchWriteCommand,
    DeleteCommand,
    DynamoDBDocumentClient,
    GetCommand,
    PutCommand,
    ScanCommand,
    UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { BackupStore, Datastore } from "@airalert/core";
import type { DataAirQuality, DataAirQualityStoredEntry, Device, Slot } from "@airalert/shared";
import { awsConfig } from "../config.ts";

/** Widest ISO range for an unbounded measurement export. */
const ISO_MIN = new Date(0).toISOString();
const ISO_MAX = "9999-12-31T23:59:59.999Z";

/**
 * DynamoDB adapter implementing the {@link Datastore} port (registration model)
 * and the {@link BackupStore} port (Admin CLI backup/restore).
 */
export class DynamoDatastore implements Datastore, BackupStore {
    private readonly doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: awsConfig.region }));
    private readonly devices = awsConfig.devicesTable;
    private readonly slotsTable = awsConfig.slotsTable;
    private readonly measurements = awsConfig.measurementsTable;

    init(): Promise<void> {
        return Promise.resolve(); // tables provisioned by Pulumi
    }

    // --- Devices ---
    async upsertDevice(input: { deviceId: string; target?: string }): Promise<void> {
        await this.doc.send(new UpdateCommand({
            TableName: this.devices,
            Key: { id: input.deviceId },
            UpdateExpression: "SET #t = if_not_exists(#t, :t), last_seen = :now, online = :on",
            ExpressionAttributeNames: { "#t": "target" },
            ExpressionAttributeValues: {
                ":t": input.target ?? null,
                ":now": new Date().toISOString(),
                ":on": true,
            },
        }));
    }
    async setDeviceStatus(deviceId: string, online: boolean): Promise<void> {
        await this.doc.send(new UpdateCommand({
            TableName: this.devices,
            Key: { id: deviceId },
            UpdateExpression: "SET online = :on, last_seen = :now",
            ExpressionAttributeValues: { ":on": online, ":now": new Date().toISOString() },
        }));
    }
    async listDevices(): Promise<Device[]> {
        const out = await this.doc.send(new ScanCommand({ TableName: this.devices }));
        return (out.Items ?? []).map((i) => this.deviceFrom(i));
    }
    async getDevice(deviceId: string): Promise<Device | null> {
        const out = await this.doc.send(new GetCommand({ TableName: this.devices, Key: { id: deviceId } }));
        return out.Item ? this.deviceFrom(out.Item) : null;
    }
    private deviceFrom(i: Record<string, unknown>): Device {
        return {
            id: i.id as string,
            target: (i.target as string | null) ?? null,
            lastSeenISO: (i.last_seen as string) ?? new Date(0).toISOString(),
            online: !!i.online,
        };
    }

    // --- Slots ---
    private slotFrom(i: Record<string, unknown>): Slot {
        return {
            id: i.id as string,
            name: i.name as string,
            interval: i.interval as number,
            deviceId: (i.device_id as string | null) ?? null,
        };
    }
    async listSlots(): Promise<Slot[]> {
        const out = await this.doc.send(new ScanCommand({ TableName: this.slotsTable }));
        return (out.Items ?? []).map((i) => this.slotFrom(i));
    }
    async getSlot(slotId: string): Promise<Slot | null> {
        const out = await this.doc.send(new GetCommand({ TableName: this.slotsTable, Key: { id: slotId } }));
        return out.Item ? this.slotFrom(out.Item) : null;
    }
    async createSlot(input: { id: string; name: string; interval: number }): Promise<void> {
        await this.doc.send(new PutCommand({
            TableName: this.slotsTable,
            Item: { id: input.id, name: input.name, interval: input.interval, device_id: null },
            ConditionExpression: "attribute_not_exists(id)",
        }));
    }
    async updateSlotSettings(slotId: string, s: { name: string; interval: number }): Promise<boolean> {
        try {
            await this.doc.send(new UpdateCommand({
                TableName: this.slotsTable,
                Key: { id: slotId },
                UpdateExpression: "SET #n = :n, #i = :iv",
                ExpressionAttributeNames: { "#n": "name", "#i": "interval" },
                ExpressionAttributeValues: { ":n": s.name, ":iv": s.interval },
                ConditionExpression: "attribute_exists(id)",
            }));
            return true;
        } catch (e) {
            if (e instanceof Error && e.name === "ConditionalCheckFailedException") return false;
            throw e;
        }
    }
    async deleteSlot(slotId: string): Promise<void> {
        await this.doc.send(new DeleteCommand({ TableName: this.slotsTable, Key: { id: slotId } }));
    }
    async assignDevice(slotId: string, deviceId: string | null): Promise<boolean> {
        // A device fills at most one slot: clear it elsewhere first.
        if (deviceId !== null) {
            const held = await this.doc.send(new ScanCommand({
                TableName: this.slotsTable,
                FilterExpression: "device_id = :d",
                ExpressionAttributeValues: { ":d": deviceId },
            }));
            for (const s of held.Items ?? []) {
                await this.doc.send(new UpdateCommand({
                    TableName: this.slotsTable,
                    Key: { id: s.id },
                    UpdateExpression: "SET device_id = :null",
                    ExpressionAttributeValues: { ":null": null },
                }));
            }
        }
        try {
            await this.doc.send(new UpdateCommand({
                TableName: this.slotsTable,
                Key: { id: slotId },
                UpdateExpression: "SET device_id = :d",
                ExpressionAttributeValues: { ":d": deviceId },
                ConditionExpression: "attribute_exists(id)",
            }));
            return true;
        } catch (e) {
            if (e instanceof Error && e.name === "ConditionalCheckFailedException") return false;
            throw e;
        }
    }
    async slotForDevice(deviceId: string): Promise<Slot | null> {
        const out = await this.doc.send(new ScanCommand({
            TableName: this.slotsTable,
            FilterExpression: "device_id = :d",
            ExpressionAttributeValues: { ":d": deviceId },
        }));
        return out.Items && out.Items[0] ? this.slotFrom(out.Items[0]) : null;
    }

    // --- Measurements ---
    async insertMeasurement(deviceId: string, data: Partial<DataAirQuality>): Promise<void> {
        await this.doc.send(new PutCommand({
            TableName: this.measurements,
            Item: {
                device_id: deviceId,
                ts: new Date().toISOString(),
                pm2_5: data.pm2_5,
                pm10: data.pm10,
                co2: data.co2,
                temperature: data.temperature,
                humidity: data.humidity,
            },
        }));
    }
    async queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]> {
        const out = await this.doc.send(new ScanCommand({
            TableName: this.measurements,
            FilterExpression: "#ts BETWEEN :from AND :to",
            ExpressionAttributeNames: { "#ts": "ts" },
            ExpressionAttributeValues: { ":from": fromISO, ":to": toISO },
        }));
        return (out.Items ?? []).map((i) => ({
            controllerID: i.device_id as string,
            timeStampISO: i.ts as string,
            data: {
                pm2_5: i.pm2_5,
                pm10: i.pm10,
                co2: i.co2,
                temperature: i.temperature,
                humidity: i.humidity,
            } as DataAirQuality,
        }));
    }

    // --- BackupStore (Admin CLI portable instances) ---
    exportMeasurements(): Promise<DataAirQualityStoredEntry[]> {
        return this.queryMeasurements(ISO_MIN, ISO_MAX);
    }
    async restoreDevice(device: Device): Promise<void> {
        await this.doc.send(new PutCommand({
            TableName: this.devices,
            Item: {
                id: device.id,
                target: device.target,
                last_seen: device.lastSeenISO,
                online: device.online,
            },
        }));
    }
    async restoreMeasurements(entries: DataAirQualityStoredEntry[]): Promise<void> {
        const items = entries.map((e) => ({
            PutRequest: {
                Item: {
                    device_id: e.controllerID,
                    ts: e.timeStampISO,
                    pm2_5: e.data.pm2_5,
                    pm10: e.data.pm10,
                    co2: e.data.co2,
                    temperature: e.data.temperature,
                    humidity: e.data.humidity,
                },
            },
        }));
        await this.batchWrite(this.measurements, items);
    }
    async clearAll(): Promise<void> {
        await this.deleteAll(this.measurements, (i) => ({ device_id: i.device_id, ts: i.ts }));
        await this.deleteAll(this.slotsTable, (i) => ({ id: i.id }));
        await this.deleteAll(this.devices, (i) => ({ id: i.id }));
    }

    /** Scan every item in a table (following pagination). */
    private async scanAll(table: string): Promise<Record<string, unknown>[]> {
        const items: Record<string, unknown>[] = [];
        let startKey: Record<string, unknown> | undefined;
        do {
            const out = await this.doc.send(new ScanCommand({ TableName: table, ExclusiveStartKey: startKey }));
            items.push(...(out.Items ?? []));
            startKey = out.LastEvaluatedKey;
        } while (startKey);
        return items;
    }

    /** Delete every item in a table, keyed by `keyOf`. */
    private async deleteAll(
        table: string,
        keyOf: (i: Record<string, unknown>) => Record<string, unknown>,
    ): Promise<void> {
        const items = await this.scanAll(table);
        await this.batchWrite(table, items.map((i) => ({ DeleteRequest: { Key: keyOf(i) } })));
    }

    /** Issue BatchWrite requests in chunks of 25 (the DynamoDB limit). */
    private async batchWrite(table: string, requests: Record<string, unknown>[]): Promise<void> {
        for (let i = 0; i < requests.length; i += 25) {
            const chunk = requests.slice(i, i + 25);
            if (chunk.length === 0) continue;
            await this.doc.send(new BatchWriteCommand({ RequestItems: { [table]: chunk } }));
        }
    }
}
