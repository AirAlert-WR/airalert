/**
 * api entrypoint (aws) — serve the shared Hono app as a Lambda via
 * `hono/aws-lambda`. The very same app the docker service runs; the hand-rolled
 * event-path switch is gone. Auth is the API Gateway Cognito authorizer, so the
 * app-level middleware is disabled here. The datastore is PostgreSQL (Amazon RDS)
 * via the same adapter; the schema is ensured once per cold start.
 */
import { handle } from "hono/aws-lambda";
import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";
import { createApi } from "../api.ts";

const datastore = new PostgresDatastore();
await datastore.init();

export const handler = handle(createApi(datastore, { auth: false }));
