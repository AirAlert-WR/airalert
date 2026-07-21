import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
    AppError,
    MutableControllerCloudSettingsSchema,
    parseWithSchema,
    ValidationError,
} from "@airalert/shared";
import {
    addController,
    delController,
    getAllControllers,
    getController,
    getDataForTime,
    getDataGuiding,
    modController,
    type Services,
} from "@airalert/core";

import { DynamoDatastore } from "./adapters/dynamo.ts";
import { S3ObjectStore } from "./adapters/s3.ts";
import { AwsIotProvisioner } from "./adapters/iot-provisioner.ts";

/**
 * AWS API Lambda: maps API Gateway proxy events to the shared `@airalert/core`
 * handlers. Authentication is handled by the API Gateway Cognito authorizer, so
 * there is no auth middleware here — the same handlers that run in the docker
 * Hono adapter run here unchanged.
 */

const svc: Services = {
    datastore: new DynamoDatastore(),
    objectStore: new S3ObjectStore(),
    provisioner: new AwsIotProvisioner(),
};

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
};

function json(statusCode: number, body: unknown): APIGatewayProxyResult {
    return { statusCode, headers: CORS, body: JSON.stringify(body) };
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
    try {
        const method = event.httpMethod;
        // Path-based routing (works behind an API Gateway {proxy+} integration).
        const segments = (event.path || "/").split("/").filter(Boolean);
        const [top, sub] = segments;
        const id = top === "controllers" ? sub : undefined;

        if (top === "controllers" && !id) {
            if (method === "GET") return json(200, await getAllControllers(svc));
            if (method === "POST") {
                const settings = parseWithSchema(
                    JSON.parse(event.body ?? "{}"),
                    MutableControllerCloudSettingsSchema,
                );
                const newId = await addController(svc, settings, Date.now());
                return json(201, { message: "Successfully added new controller", id: newId });
            }
        }
        if (top === "controllers" && id) {
            if (method === "GET") return json(200, await getController(svc, id));
            if (method === "PUT") {
                const settings = parseWithSchema(
                    JSON.parse(event.body ?? "{}"),
                    MutableControllerCloudSettingsSchema,
                );
                await modController(svc, id, settings);
                return json(200, { message: `Successfully updated controller ${id}` });
            }
            if (method === "DELETE") {
                await delController(svc, id);
                return json(200, { message: `Successfully deleted controller ${id}` });
            }
        }
        if (top === "data" && sub === "guiding" && method === "GET") {
            return json(200, getDataGuiding());
        }
        if (top === "data" && sub === "forTime" && method === "GET") {
            const untilTimeStamp = event.queryStringParameters?.untilTimeStamp;
            const segments = event.queryStringParameters?.segments;
            if (!untilTimeStamp || !segments) {
                throw new ValidationError("Query parameters 'untilTimeStamp' and 'segments' are required");
            }
            const result = await getDataForTime(
                svc,
                untilTimeStamp,
                Number.parseInt(segments, 10),
                new Date().toISOString(),
            );
            return json(200, result);
        }

        throw new AppError("Invalid request", 404);
    } catch (e) {
        const err = e instanceof AppError ? e : new AppError("Unexpected error occurred");
        if (!(e instanceof AppError)) console.error("Handler error:", e);
        return json(err.statusCode, { message: err.message });
    }
}
