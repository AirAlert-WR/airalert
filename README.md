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
├── infra/                      # DEPLOY (Bun): platform abstraction + config-as-code
│   ├── interfaces.ts           #   Platform: datastore·objectStore·broker·auth·compute
│   └── platforms/{docker,…}    #   native infra per target (images, containers, gen'd config)
├── core/                       # DOMAIN (Deno): ports + handlers — no framework/driver/SDK
│   ├── ports.ts                #   Datastore·ObjectStore ports the handlers depend on
│   └── handlers/               #   business logic (controllers, data, ingest)
├── services/                   # RUNTIME (Deno): per-platform entrypoints + adapters
│   ├── docker/                 #   Hono API + MQTT ingest + Postgres/MinIO adapters
│   └── aws/                    #   Lambda entrypoints + DynamoDB/S3/IoT adapters
├── shared/                     # single source of truth: Zod domain + MQTT types (→ JSON Schema → Python)
├── frontend/                   # web dashboard (Deno + Vite + SolidJS + Kobalte + Corvu)
└── controller/                 # device targets (rpi = Python/uv) — uniform contract, app+prep+image each
```

Three layers keep the design cloud-native and portable: **`core/`** holds the
platform-agnostic business logic behind ports; **`services/<platform>`** provides
the runtime adapters + entrypoint (docker uses Hono + Postgres/MinIO; AWS will use
Lambda + DynamoDB); **`infra/`** provisions each platform's native infrastructure
and wires the two together. The same handlers run everywhere.

## Runtimes

Everything runs on **[Deno](https://deno.com/)** — the `shared/` type package,
the services, tooling, and the `frontend/` (Vite executes under Deno).

The **one exception** is the Pulumi program at the repo root (`infra/`): Pulumi
has no official Deno runtime ([pulumi/pulumi#3838](https://github.com/pulumi/pulumi/issues/3838)),
so it runs on **[Bun](https://bun.sh/)**. Its `package.json` lives at the root;
Deno's config coexists via `deno.json` (`nodeModulesDir: none`, `infra` excluded).

The controller is a **Rust** workspace (`controller/`): a shared `no_std` core
plus one crate per hardware target (`rpi`, `esp32`).

## Platform abstraction

`infra/interfaces.ts` defines the contracts; each target under
`infra/platforms/` implements them with that platform's native services. Select
the target with `pulumi config set airalert:platform <name>`.

| Component | docker (self-hosted) | aws | azure *(planned)* |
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
shared/src/*.ts ──► shared/schema/airalert.controller.schema.json ──► controller/core
  (Zod, SSOT)          (flat MQTT wire subset, language-neutral)         (no_std Rust structs via
                                                                          typify @ cargo build; shared
                                                                          by every hardware target)
```

Regenerate the schema with `deno task gen:types`; the Rust wire types are then
generated at `cargo build` from the committed controller schema (`core/build.rs`,
rewritten to `no_std` so both the std `rpi` and the `no_std` `esp32` target share
them). The full `shared/schema/airalert.schema.json` is still emitted as a
language-neutral reference for all domain types.

## Deploy

Pulumi is the sole orchestrator — the same `pulumi up` brings the stack up
locally (docker platform) or on a cloud target. All deploy-time config (broker
auth, identity provisioning, …) is **generated from TypeScript** at deploy time,
not kept as static files.

```bash
bun install
pulumi login --local          # self-managed state
pulumi stack init dev
pulumi config set airalert:platform docker   # or 'aws' (run `deno task build:aws` first); azure planned
pulumi up
```

## Admin CLI (portable instances)

A platform-agnostic rescue tool for the state that must survive a re-deploy —
devices, slots (with assignments) and measurement history. It works directly
over the `AdminStore` ports (not the frontend) and reads/writes a single
portable JSON snapshot, so an instance can even move between platforms.

```bash
deno task admin export backup.json            # dump the current instance
deno task admin import backup.json --clear    # restore an exact replica
deno task admin import backup.json            # merge onto existing state
deno task admin import backup.json --platform aws
```

The platform defaults to `$AIRALERT_PLATFORM` (or `docker`); the selected
adapter reads its connection settings from the same env vars the services use.

## Status

| Area | State |
|------|-------|
| Monorepo skeleton, `shared/` types + cross-language type-sync | ✅ |
| Deno services (REST API + MQTT ingest), OIDC-discovery auth | ✅ |
| Central Pulumi/Bun at root + platform abstraction; **docker** target (FusionAuth, EMQX, Postgres, MinIO) | ✅ |
| Config-as-code (deploy config generated from TS); Pulumi-only orchestration | ✅ |
| Cloud-native reshape: business logic behind ports (`core/`), docker runtime adapters (`services/docker`) | ✅ |
| AWS reference target: same handlers on Lambda · API GW · DynamoDB · Cognito · IoT Core | ✅ (static) |
| Frontend off Amplify → SolidJS + Vite + Kobalte + Corvu (on Deno), OIDC + shared Zod | ✅ |
| Registration model: self-id + MQTT announce/LWT, virtual slots, devices+slots UI | ✅ |
| Admin CLI: portable-instance backup/restore/export/import over the ports | ✅ |
| Pi image pipeline (Buildroot) + first-boot fetch + token-gated bootstrap; thin Nix | ✅ |
| Controller = Rust workspace (`core` no_std + `hardware/{rpi,esp32}` + `xtask`); Python dropped | ✅ |
| rpi target: registration model, SDS011/SCD41 drivers, Buildroot image | ✅ |
| Thin NixOS module: embeds the Podman stack (generated from the same config-as-code) | ✅ |
| esp32 target (ESP32-C3/C6, Embassy/no_std): Wi-Fi + MQTT uplink, eFuse-MAC id | ✅ |
| esp32 options: real SCD41/SDS011 drivers, TLS broker, Wi-Fi provisioning portal | ✅ |
| Azure target | 🔜 later |

Verification is currently static (typecheck, unit tests); the running stack
(`pulumi up`) is exercised on a host with Docker.
