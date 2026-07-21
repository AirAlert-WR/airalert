# AirAlert

Monorepo for the **AirAlert** air-quality project: IoT controllers measure the
air, publish over MQTT, and a cloud stores the data and serves a web dashboard.

This repo consolidates the three former repositories
([`server_repository`](https://github.com/AirAlert-WR/server_repository),
[`web_panel`](https://github.com/AirAlert-WR/web_panel),
[`IoT_controller`](https://github.com/AirAlert-WR/IoT_controller)) into one and
is driven end-to-end by **Pulumi**: a set of component interfaces (auth, MQTT
broker, datastore, object store, compute) with **platform-native**
implementations selected per stack.

## Layout

```
airalert/
├── Pulumi.yaml, package.json   # central Pulumi deploy — runs on Bun, at the root
├── infra/                      # Pulumi program
│   ├── interfaces.ts           #   platform abstraction (auth, broker, datastore, …)
│   └── platforms/              #   docker (self-hosted) · aws · azure (native components)
├── shared/                     # single source of truth: Zod domain + MQTT types (→ JSON Schema → Python)
├── cloud/
│   ├── services/               # Deno services: REST API + MQTT ingest worker (pluggable backends)
│   ├── frontend/               # web dashboard (later)
│   └── deploy/                 # docker-compose dev mirror of the docker platform
└── controller/                 # Raspberry-Pi program (Python)
```

## Runtimes

Everything runs on **[Deno](https://deno.com/)** — the `shared/` type package,
the services, tooling, and (later) the frontend.

The **one exception** is the Pulumi program at the repo root (`infra/`): Pulumi
has no official Deno runtime ([pulumi/pulumi#3838](https://github.com/pulumi/pulumi/issues/3838)),
so it runs on **[Bun](https://bun.sh/)**. Its `package.json` lives at the root;
Deno's config coexists via `deno.json` (`nodeModulesDir: none`, `infra` excluded).

The controller runs on **Python 3.11+**.

## Platform abstraction

`infra/interfaces.ts` defines the contracts; each target under
`infra/platforms/` implements them with that platform's native services. Select
the target with `pulumi config set airalert:platform <name>`.

| Component | docker (self-hosted) | aws *(planned)* | azure *(planned)* |
|-----------|----------------------|-----------------|-------------------|
| Auth (OIDC) | FusionAuth | Cognito | Entra ID |
| MQTT broker | EMQX | IoT Core | IoT Hub |
| Datastore | PostgreSQL | DynamoDB | Cosmos DB |
| Object store | MinIO | S3 | Blob Storage |
| Compute | Docker containers | ECS/Fargate | Container Apps |

The Deno services stay a single codebase; their backends are chosen at runtime
by the env vars Pulumi injects, so the same service image runs on every target.

## Type synchronisation (cloud ⇄ controller)

MQTT payload and config types are defined **once** as Zod schemas in
`shared/src`, then generated for the controller:

```
shared/src/*.ts  ──►  shared/schema/airalert.schema.json  ──►  controller/src/generated/models.py
   (Zod, SSOT)          (JSON Schema, language-neutral)          (Pydantic v2 models)
```

Regenerate with `deno task gen:types` (needs `datamodel-code-generator` for the
Python step). Both generated artifacts are committed.

## Deploy

```bash
# Quick local bring-up (mirrors the docker platform):
cd cloud/deploy && docker compose up --build

# …or with Pulumi (self-managed state):
bun install
pulumi login --local
pulumi stack init dev
pulumi up            # platform defaults to 'docker'
```

## Status

| Area | State |
|------|-------|
| Monorepo skeleton, `shared/` types + type-sync, `controller/` carried over | ✅ |
| Deno services (REST API + MQTT ingest), OIDC-discovery auth | ✅ |
| Central Pulumi/Bun at root + platform abstraction; **docker** target (FusionAuth, EMQX, Postgres, MinIO) | ✅ |
| Service backend adapters (datastore/…); pluggable per platform | 🔜 |
| Controller hardening: `uv`, TOML config, per-session config download | 🔜 |
| Raspberry-Pi-OS-Lite image pipeline; AWS/Azure targets; frontend off Amplify | 🔜 later |

Verification is currently static (typecheck, unit tests, `docker compose
config`); the running stack (`pulumi up` / `docker compose up`) is exercised on a
host with Docker.
