import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
    AppError,
    MutableSlotSettingsSchema,
    parseWithSchema,
    ValidationError,
} from "@airalert/shared";
import {
    assignDevice,
    createSlot,
    deleteSlot,
    getDataForTime,
    getDataGuiding,
    getSlot,
    listDevices,
    listSlots,
    updateSlot,
} from "@airalert/core";

import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";

/**
 * AWS API Lambda (registration model): maps API Gateway proxy events to the
 * shared handlers. Auth is the API Gateway Cognito authorizer — the same
 * handlers as the docker Hono adapter run here. The datastore is PostgreSQL
 * (Amazon RDS) via the same adapter the docker services use; the schema is
 * ensured once per cold start.
 */
const datastore = new PostgresDatastore();
await datastore.init();
const CORS = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
const json = (statusCode: number, body: unknown): APIGatewayProxyResult => ({
    statusCode,
    headers: CORS,
    body: JSON.stringify(body),
});

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
    try {
        const method = event.httpMethod;
        const seg = (event.path || "/").split("/").filter(Boolean);
        const [top, id, action] = seg;
        const body = () => parseWithSchema(JSON.parse(event.body ?? "{}"), MutableSlotSettingsSchema);

        if (top === "devices" && !id && method === "GET") return json(200, await listDevices(datastore));

        if (top === "slots" && !id) {
            if (method === "GET") return json(200, await listSlots(datastore));
            if (method === "POST") {
                const slotId = await createSlot(datastore, body(), Date.now());
                return json(201, { message: "Slot created", id: slotId });
            }
        }
        if (top === "slots" && id && !action) {
            if (method === "GET") return json(200, await getSlot(datastore, id));
            if (method === "PUT") {
                await updateSlot(datastore, id, body());
                return json(200, { message: `Slot ${id} updated` });
            }
            if (method === "DELETE") {
                await deleteSlot(datastore, id);
                return json(200, { message: `Slot ${id} deleted` });
            }
        }
        if (top === "slots" && id && action === "assign" && method === "POST") {
            const deviceId = (JSON.parse(event.body ?? "{}") as { deviceId?: string | null }).deviceId ?? null;
            await assignDevice(datastore, id, deviceId);
            return json(200, { message: deviceId ? `Assigned ${deviceId}` : "Cleared assignment" });
        }
        if (top === "data" && id === "guiding" && method === "GET") return json(200, getDataGuiding());
        if (top === "data" && id === "forTime" && method === "GET") {
            const untilTimeStamp = event.queryStringParameters?.untilTimeStamp;
            const segments = event.queryStringParameters?.segments;
            if (!untilTimeStamp || !segments) {
                throw new ValidationError("Query parameters 'untilTimeStamp' and 'segments' are required");
            }
            return json(200, await getDataForTime(datastore, untilTimeStamp, Number.parseInt(segments, 10), new Date().toISOString()));
        }

        throw new AppError("Invalid request", 404);
    } catch (e) {
        const err = e instanceof AppError ? e : new AppError("Unexpected error occurred");
        if (!(e instanceof AppError)) console.error("Handler error:", e);
        return json(err.statusCode, { message: err.message });
    }
}
