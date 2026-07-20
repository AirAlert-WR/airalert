# AirAlert infrastructure (Pulumi)

Provider-neutral infrastructure as code. Deploys the entire stack — PostgreSQL,
MinIO, EMQX, Keycloak, and the `api`/`ingest` Deno services — as Docker
containers, so it runs against **any** Docker host (local, a VPS, a cloud VM).

The topology is identical to `../deploy/docker-compose.yml`; this program is the
production-grade, stateful equivalent.

## Requirements

- **[Bun](https://bun.sh/)** — this program runs on the Bun runtime (Pulumi has
  no official Deno runtime; see the repo root README).
- **Pulumi CLI ≥ 3.227** (for `runtime: bun` support).
- A reachable **Docker** daemon.

## State backend (self-managed)

This project uses a self-managed backend — no Pulumi Cloud account. Pick a
location and log in before the first `up`:

```bash
# Local files (simplest):
pulumi login --local
# …or an S3-compatible bucket (e.g. the same MinIO), for team/CI use:
# pulumi login s3://airalert-pulumi-state?endpoint=localhost:9000&...
```

## Deploy

```bash
cd cloud/infra
bun install
pulumi stack init dev
pulumi up
```

Useful outputs after `up`: `apiUrl`, `keycloakUrl`, `minioConsoleUrl`,
`emqxDashboardUrl`, `mqttEndpoint`.

## Configuration

Sensible dev defaults are baked in; override per stack with `pulumi config set`:

| Key | Default | Meaning |
|-----|---------|---------|
| `authEnabled` | `false` | enforce OIDC bearer auth on the API |
| `pgPassword` / `minioPassword` | dev values | **change for anything real** |
| `deviceMqttHost` | `localhost` | host controllers use to reach the broker |
| `s3PublicEndpoint` | `http://localhost:9000` | base URL for device config links |
| `apiPort`, `mqttPort`, `keycloakPort`, … | see `config.ts` | published host ports |

> Passwords default to dev values for a friction-free first run. Set real ones
> (`pulumi config set --secret pgPassword …`) before exposing the stack.
