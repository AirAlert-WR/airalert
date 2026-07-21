# services/docker

The **docker platform's runtime** — the thin adapter that maps its native
transport to the shared `@airalert/core` handlers. This is where Hono lives (one
platform's HTTP adapter, not a universal service).

| File | Role |
|------|------|
| `api.ts` | Hono HTTP server; routes → core handlers, wired with the adapters below |
| `ingest.ts` | MQTT worker; `+/sensor` → `handleMeasurement`, re-triggers `<id>/task` |
| `auth.ts` | OIDC bearer middleware (discovery-based; on AWS this moves to the gateway) |
| `adapters/postgres.ts` | `Datastore` port over PostgreSQL (`postgres.js`) |
| `adapters/minio.ts` | `ObjectStore` port over S3-compatible storage (works for MinIO + AWS S3) |
| `adapters/schema.sql` | schema applied idempotently by `PostgresDatastore.init()` |
| `config.ts` | runtime env configuration |

## Local run

Configuration comes from the environment (Pulumi injects it in the deployed
stack). For local dev, export the vars (`DATABASE_URL`, `MQTT_URL`, `S3_*`,
`AUTH_ENABLED=false`, …) then:

```bash
deno task api        # from the repo root
deno task ingest
```

In a real deploy you don't run these directly — `pulumi up` (platform `docker`)
builds the images from `Dockerfile.api` / `Dockerfile.ingest` and runs them.
