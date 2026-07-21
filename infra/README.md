# AirAlert infrastructure (Pulumi)

The central deploy program. The whole architecture is driven from here: it runs
on **Bun** (Pulumi has no official Deno runtime) and its `package.json` /
`Pulumi.yaml` live at the **repo root**.

## Platform abstraction

`interfaces.ts` defines the component contracts — `Platform` with `datastore()`,
`objectStore()`, `broker()`, `auth()`, `compute()`. Each target under
`platforms/` implements them with that platform's native services:

- **`platforms/docker`** — self-hosted: PostgreSQL, MinIO, EMQX, FusionAuth, and
  the api/ingest containers on one Docker network. *(implemented)*
- **`platforms/aws`** — DynamoDB, S3, Cognito, IoT Core, and the api/ingest
  Lambdas behind API Gateway. Bundle the Lambdas first: `deno task build:aws`.
  *(implemented — statically verified; deploy needs an AWS account)*
- **`platforms/azure`** — native components. *(planned)*

`index.ts` selects the target from `pulumi config get airalert:platform`
(default `docker`), composes its components, merges each one's environment
fragment, and injects that into the services — so the same service images run on
every platform.

### Config-as-code

Deploy-time configuration is **generated from TypeScript**, not stored as static
files. E.g. `platforms/docker/config/` builds the EMQX broker config and the
FusionAuth kickstart from typed inputs at deploy time. Pulumi is the sole
orchestrator — there is no `docker-compose.yml`; `pulumi up` brings the docker
platform up locally just as it does a cloud target.

### Adding a platform

Implement the `Platform` interface in `platforms/<name>/index.ts` (returning the
same `ComponentResult` env fragments), then add a case to `selectPlatform()` in
`index.ts`. Nothing else changes.

## Requirements

- **Bun**, **Pulumi CLI ≥ 3.227** (for `runtime: bun`), and — for the docker
  platform — a reachable **Docker** daemon.

## Run

```bash
bun install                 # from the repo root
pulumi login --local        # self-managed state
pulumi stack init dev
pulumi config set airalert:platform docker   # default
pulumi up
```

Outputs: `apiUrl`, `authIssuer`, `authUrl`, `minioConsoleUrl`,
`emqxDashboardUrl`, `mqttEndpoint`.

## Configuration

Dev defaults are baked in; override per stack with `pulumi config set` (e.g.
`--secret pgPassword …`, `authEnabled true`, `deviceMqttHost <public-host>`).
See `config.ts` for the full list.
