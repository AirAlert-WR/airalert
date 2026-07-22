/**
 * api entrypoint (docker) — serve the shared Hono app with Deno's HTTP server.
 * Auth is enforced in the app (OIDC middleware).
 */
import { serverConfig } from "../config.ts";
import { PostgresDatastore } from "../../../datastore/runtime/postgres.ts";
import { createApi } from "../api.ts";

const datastore = new PostgresDatastore();
await datastore.init();

const app = createApi(datastore, { auth: true });
console.log(`AirAlert API (docker) listening on :${serverConfig.port}`);
Deno.serve({ port: serverConfig.port }, app.fetch);
