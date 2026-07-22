# AirAlert

Monorepo for the **AirAlert** air-quality project: IoT controllers measure the
air, publish over MQTT, and a cloud stores the data and serves a web dashboard.

This repo consolidates the three former repositories
([`server_repository`](https://github.com/AirAlert-WR/server_repository),
[`web_panel`](https://github.com/AirAlert-WR/web_panel),
[`IoT_controller`](https://github.com/AirAlert-WR/IoT_controller)) into one and
is driven end-to-end by **Pulumi**: `stack.ts` composes a set of self-contained
modules (datastore, broker, auth, compute, frontend) with **platform-native**
implementations selected **per module**.

## Layout

```
airalert/
├── cloud/                      # the server side — one Deno workspace member
│   ├── Pulumi.yaml, package.json, deno.json   # Pulumi (Bun) + cloud-only deps live here
│   ├── stack.ts                # COMPOSE (Bun): picks a platform per module + wires them
│   ├── modules/                # one folder per service — its whole vertical slice:
│   │   ├── config.ts           #   central deploy config (cfg + per-module platform)
│   │   ├── images.ts, podman.ts    #   Pulumi-free SSOT: image tags + the NixOS/Podman view
│   │   └── <service>/
│   │       ├── module.ts       #   neutral contract: port/ENV/descriptor (no framework)
│   │       ├── runtime/        #   the service itself (Deno adapters, SPA, …)
│   │       └── deploy/{docker,aws}  #   a Pulumi ComponentResource per platform (docker is the fallback)
│   ├── core/                   # DOMAIN (Deno): handlers — no framework/driver/SDK
│   └── admin/                  # portable-instance CLI over the ports
├── shared/                     # single source of truth: Zod domain + MQTT types (→ JSON Schema)
├── controller/                 # device firmware — Rust workspace (rpi, esp32); built out-of-band
└── nix/                        # thin NixOS module + generator (reads cloud/modules/podman.ts)
```

Top level = the three real worlds: **`cloud/`** (server), **`controller/`**
(firmware), **`shared/`** (the SSOT both consume). A module owns its whole
vertical slice: **`module.ts`** is the neutral contract (runtime port, ENV bind
points, descriptor) with zero framework dependencies, so handlers, runtime
adapters and deploy all import it without inheriting Pulumi. **`runtime/`** is the
service (docker uses Hono + Postgres; AWS uses Lambda + DynamoDB).
**`deploy/<platform>.ts`** provisions that platform's native resources. `stack.ts`
reads each module's descriptor, picks a platform, and threads the env + non-env
exports + dependencies from one module to the next. The same `cloud/core/`
handlers run everywhere.

## Runtimes

Everything runs on **[Deno](https://deno.com/)** — the `shared/` type package,
`cloud/core/`, the modules' `runtime/`, tooling, and the frontend SPA (Vite
executes under Deno). The Deno workspace has two members: `shared/` (owns `zod`)
and `cloud/` (owns the server-side deps: hono, jose, postgres, mqtt, aws-sdk).

The **one exception** is the Pulumi program (`cloud/stack.ts` + `cloud/modules/**/deploy`):
Pulumi has no official Deno runtime ([pulumi/pulumi#3838](https://github.com/pulumi/pulumi/issues/3838)),
so it runs on **[Bun](https://bun.sh/)**. Its `package.json` lives in `cloud/`;
run `pulumi up` from there. Deno's config coexists via the workspace `deno.json`
files (`nodeModulesDir: none`).

The controller is a **Rust** workspace (`controller/`): a shared `no_std` core
plus one crate per hardware target (`rpi`, `esp32`). It is built out-of-band
(Nix devshell + `xtask` + git hooks), never during `pulumi up` — build ≠ deploy.

## Platform abstraction

Each module's `deploy/` provides one `ComponentResource` per platform (e.g.
`DockerDatastore` / `AwsDatastore`), with docker as the default and fallback
(docker runs everywhere, including cloud VMs). `stack.ts` picks the class and
wires them — env fragments read off each component's `env`, ordering via
`dependsOn`, cross-module values (ARNs) as typed constructor args. Choose per
module with `pulumi config set airalert:<module>Platform <name>`, or set a global
default with `airalert:platform`.

| Module | docker (self-hosted) | aws | azure *(planned)* |
|-----------|----------------------|-----------------|-------------------|
| auth (OIDC) | FusionAuth | Cognito | Entra ID |
| broker (MQTT) | EMQX | IoT Core | IoT Hub |
| datastore | PostgreSQL | DynamoDB | Cosmos DB |
| compute | Docker containers | Lambda + API GW | Container Apps |
| frontend | nginx (built SPA) | *(S3 + CloudFront)* | Static Web Apps |

The Deno runtime stays a single codebase; each module's backend is chosen at
runtime by the env vars its deploy injects, so the same image runs on every target.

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
| Central Pulumi/Bun at root + platform abstraction; **docker** target (FusionAuth, EMQX, Postgres) | ✅ |
| Config-as-code (deploy config generated from TS); Pulumi-only orchestration | ✅ |
| Cloud-native reshape: business logic behind ports (`core/`), runtime adapters per module | ✅ |
| Module-focused restructure: `modules/<service>/{module,runtime,deploy}` composed by `stack.ts` | ✅ |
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
