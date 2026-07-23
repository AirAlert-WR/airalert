/**
 * api entrypoint (docker) — the collection's **runtime composition root** for the
 * api service. Like `composeStack` on the deploy side, it lives outside every
 * module and is therefore allowed to wire several modules together: it builds the
 * datastore adapter and the api's cross-module capabilities (auth middleware,
 * device bootstrap) and injects them into compute's neutral `createApi`. The
 * modules themselves import nothing across a package boundary (Grundgesetz G1).
 *
 * Serves the shared Hono app with Deno's HTTP server; auth is enforced in the app.
 */
import { serverConfig } from "@airalert/modules/compute/runtime/config.ts";
import { createApi } from "@airalert/modules/compute/runtime/api.ts";
import { PostgresDatastore } from "@airalert/modules/datastore/runtime/postgres.ts";
import { buildBootstrapToml } from "@airalert/modules/broker/runtime/bootstrap.ts";
import { requireAuth, requireAuthOrBootstrapToken } from "@airalert/modules/auth/runtime/middleware.ts";

const datastore = new PostgresDatastore();
await datastore.init();

const app = createApi(
    datastore,
    { requireAuth, requireAuthOrBootstrapToken, buildBootstrapToml },
    { auth: true },
);
console.log(`AirAlert API (docker) listening on :${serverConfig.port}`);
Deno.serve({ port: serverConfig.port }, app.fetch);
