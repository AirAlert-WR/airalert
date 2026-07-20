# Cloud services (Deno)

Two long-running Deno services replace the former Amplify Lambdas.

## `api/` — REST API

Hono app exposing the dashboard's REST API (formerly the `controllerHandler` +
`dataHandler` Lambdas behind API Gateway). Bearer tokens are validated against
Keycloak (OIDC); set `AUTH_ENABLED=false` for local dev.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/controllers` | list controller ids |
| POST | `/controllers` | register a controller (returns id + uploads config archive) |
| GET | `/controllers/:id` | controller settings |
| PUT | `/controllers/:id` | update name/interval |
| DELETE | `/controllers/:id` | remove controller + config + measurements |
| GET | `/data/guiding` | static reference values |
| GET | `/data/forTime?untilTimeStamp=&segments=` | time-aligned measurements per controller |
| GET | `/health` | liveness |

## `ingest/` — MQTT worker

Subscribes to `+/sensor`, stores each authorized controller's measurement in
Postgres, then re-triggers a measurement on `<id>/task` after the controller's
interval. Replaces the AWS IoT rule + `HandleMeasurementLambda`.

## Backing services (provider-neutral)

- **PostgreSQL** — controllers + measurements (`db/schema.sql`, auto-applied on boot)
- **MinIO / S3** — device config archives
- **EMQX** — MQTT broker; authenticates devices against the `controllers` table
  (`sha256`, `salt_position = prefix`)
- **Keycloak** — OIDC for the API

## Local run

```bash
cp .env.example .env       # adjust as needed
deno task api              # from repo root
deno task ingest
deno task test             # unit tests
```

Configuration is read from the environment — see `.env.example` and
`common/config.ts`. In the deployed stack Pulumi injects these (Phase 3).
