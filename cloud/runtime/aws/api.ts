/**
 * api entrypoint (aws) — runtime composition root serving the shared Hono app as
 * a Lambda via `hono/aws-lambda`. The same app the docker service runs. Auth is
 * the API Gateway Cognito authorizer, so the app-level middleware is disabled
 * (`auth: false`); the injected middleware is unused but the device bootstrap
 * builder is still needed by the `/config/bootstrap` route. The datastore is
 * PostgreSQL (Amazon RDS) via the same adapter; the schema is ensured once per
 * cold start.
 */
import { handle } from "hono/aws-lambda";
import { createApi } from "@airalert/modules/compute/runtime/api.ts";
import { PostgresDatastore } from "@airalert/modules/datastore/runtime/postgres.ts";
import { buildBootstrapToml } from "@airalert/modules/broker/runtime/bootstrap.ts";
import { requireAuth, requireAuthOrBootstrapToken } from "@airalert/modules/auth/runtime/middleware.ts";

const datastore = new PostgresDatastore();
await datastore.init();

export const handler = handle(
    createApi(
        datastore,
        { requireAuth, requireAuthOrBootstrapToken, buildBootstrapToml },
        { auth: false },
    ),
);
