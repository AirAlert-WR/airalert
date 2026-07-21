import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    DeleteCommand,
    DynamoDBDocumentClient,
    GetCommand,
    PutCommand,
    ScanCommand,
    UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { ControllerRecord, CreateControllerInput, Datastore } from "@airalert/core";
import type { DataAirQuality, DataAirQualityStoredEntry } from "@airalert/shared";
import { awsConfig } from "../config.ts";

/** DynamoDB adapter implementing the {@link Datastore} port (AWS platform). */
export class DynamoDatastore implements Datastore {
    private readonly doc = DynamoDBDocumentClient.from(
        new DynamoDBClient({ region: awsConfig.region }),
    );
    private readonly controllers = awsConfig.controllersTable;
    private readonly measurements = awsConfig.measurementsTable;

    /** Tables are provisioned by Pulumi. */
    init(): Promise<void> {
        return Promise.resolve();
    }

    async listControllerIds(): Promise<string[]> {
        const out = await this.doc.send(
            new ScanCommand({ TableName: this.controllers, ProjectionExpression: "id" }),
        );
        return (out.Items ?? []).map((i) => i.id as string).sort();
    }

    async getController(id: string): Promise<ControllerRecord | null> {
        const out = await this.doc.send(new GetCommand({ TableName: this.controllers, Key: { id } }));
        if (!out.Item) return null;
        return {
            id: out.Item.id,
            name: out.Item.name,
            interval: out.Item.interval,
            configUrl: out.Item.configUrl ?? "",
        };
    }

    async hasController(id: string): Promise<boolean> {
        const out = await this.doc.send(
            new GetCommand({ TableName: this.controllers, Key: { id }, ProjectionExpression: "id" }),
        );
        return !!out.Item;
    }

    async createController(input: CreateControllerInput): Promise<void> {
        await this.doc.send(
            new PutCommand({
                TableName: this.controllers,
                Item: {
                    id: input.id,
                    name: input.name,
                    interval: input.interval,
                    configUrl: input.configUrl,
                },
                ConditionExpression: "attribute_not_exists(id)",
            }),
        );
    }

    async updateControllerSettings(
        id: string,
        settings: { name: string; interval: number },
    ): Promise<boolean> {
        try {
            await this.doc.send(
                new UpdateCommand({
                    TableName: this.controllers,
                    Key: { id },
                    UpdateExpression: "SET #n = :n, #i = :iv",
                    ExpressionAttributeNames: { "#n": "name", "#i": "interval" },
                    ExpressionAttributeValues: { ":n": settings.name, ":iv": settings.interval },
                    ConditionExpression: "attribute_exists(id)",
                }),
            );
            return true;
        } catch (e) {
            if (e instanceof Error && e.name === "ConditionalCheckFailedException") return false;
            throw e;
        }
    }

    async deleteController(id: string): Promise<void> {
        await this.doc.send(new DeleteCommand({ TableName: this.controllers, Key: { id } }));
    }

    async insertMeasurement(controllerId: string, data: Partial<DataAirQuality>): Promise<void> {
        await this.doc.send(
            new PutCommand({
                TableName: this.measurements,
                Item: {
                    controller_id: controllerId,
                    ts: new Date().toISOString(),
                    pm2_5: data.pm2_5,
                    pm10: data.pm10,
                    co2: data.co2,
                    temperature: data.temperature,
                    humidity: data.humidity,
                },
            }),
        );
    }

    async queryMeasurements(fromISO: string, toISO: string): Promise<DataAirQualityStoredEntry[]> {
        const out = await this.doc.send(
            new ScanCommand({
                TableName: this.measurements,
                FilterExpression: "#ts BETWEEN :from AND :to",
                ExpressionAttributeNames: { "#ts": "ts" },
                ExpressionAttributeValues: { ":from": fromISO, ":to": toISO },
            }),
        );
        return (out.Items ?? []).map((i) => ({
            controllerID: i.controller_id as string,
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

    async getInterval(id: string): Promise<number | null> {
        const out = await this.doc.send(
            new GetCommand({
                TableName: this.controllers,
                Key: { id },
                ProjectionExpression: "#i",
                ExpressionAttributeNames: { "#i": "interval" },
            }),
        );
        return (out.Item?.interval as number | undefined) ?? null;
    }
}
