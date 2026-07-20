# AirAlert

Monorepo for the **AirAlert** air-quality project: IoT controllers measure the
air, publish over MQTT, and a self-hostable cloud stores the data and serves a
web dashboard.

This repo consolidates the three former repositories
([`server_repository`](https://github.com/AirAlert-WR/server_repository),
[`web_panel`](https://github.com/AirAlert-WR/web_panel),
[`IoT_controller`](https://github.com/AirAlert-WR/IoT_controller)) into one,
replaces the manual AWS/Amplify setup with **Pulumi (TypeScript IaC)**, and keeps
the MQTT types in sync across cloud and controller through a single source of
truth.

## Layout

```
airalert/
├── shared/          # Single source of truth: Zod domain + MQTT types (→ JSON Schema → Python)
├── cloud/
│   ├── services/    # Deno services: REST API + MQTT ingest worker  (Phase 2)
│   ├── frontend/    # Web dashboard (Vite), decoupled from Amplify   (Phase 4)
│   └── infra/       # Pulumi program, provider-neutral, Docker-based (Phase 3)
└── controller/      # Raspberry-Pi program (Python) — carried over unchanged
```

## Runtimes

The project runs on **[Deno](https://deno.com/)** everywhere — services, the
`shared/` type package, tooling, and the frontend.

The **one exception** is the Pulumi infrastructure program in `cloud/infra`:
Pulumi has no official Deno runtime yet
([pulumi/pulumi#3838](https://github.com/pulumi/pulumi/issues/3838)), so that
folder runs on **[Bun](https://bun.sh/)** (an officially supported Pulumi
runtime). It is the only non-Deno island in the repo.

The controller runs on **Python 3.11+**.

## Type synchronisation (cloud ⇄ controller)

MQTT payload and config types are defined **once** as Zod schemas in
`shared/src`. From there they are generated for other languages:

```
shared/src/*.ts  ──►  shared/schema/airalert.schema.json  ──►  controller/src/generated/models.py
   (Zod, SSOT)          (JSON Schema, language-neutral)          (Pydantic v2 models)
```

Regenerate after changing any schema:

```bash
deno task gen:types
```

(Requires `datamodel-code-generator` on PATH for the Python step:
`pip install datamodel-code-generator`.)

The generated JSON Schema and Python models are committed so the controller
builds without running the generator.

## Status

| Phase | Scope | State |
|-------|-------|-------|
| 1 | Monorepo skeleton, `shared/` types + type-sync, `controller/` carried over | ✅ done |
| 2 | Deno services: REST API + MQTT ingest worker (Postgres/MinIO/EMQX) | ✅ done |
| 3 | Pulumi IaC + docker-compose: provider-neutral stack (EMQX, Postgres, MinIO, Keycloak, services) | ✅ done |
| 4 | Frontend off Amplify, wired to new API/auth; full end-to-end verification | ⏳ next |

Bring the whole stack up locally with `cd cloud/deploy && docker compose up --build`,
or deploy it with Pulumi from `cloud/infra` (`bun install && pulumi up`).

## Target architecture (provider-neutral)

The former AWS-managed services are replaced by self-hostable, provider-neutral
components deployed as containers via Pulumi's Docker provider (runs locally, on
any VPS, or any cloud VM — no AWS account required):

| Former (AWS) | Provider-neutral replacement |
|--------------|------------------------------|
| IoT Core (MQTT) | EMQX (self-hosted MQTT broker) |
| Cognito | Keycloak (self-hosted OIDC) |
| DynamoDB | PostgreSQL |
| S3 (config bucket) | MinIO (S3-compatible) |
| Lambda + API Gateway | Deno container services (REST API + ingest worker) |
| IoT Device Shadow | Desired settings in Postgres + retained MQTT message |
