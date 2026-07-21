# @airalert/shared

The **single source of truth** for domain types shared between the cloud
(TypeScript) and the controller (Python).

## What lives here

| File | Contents |
|------|----------|
| `src/data.ts` | Air-quality measurement types (`DataAirQuality`, stored/entry variants) |
| `src/controller.ts` | Cloud-side controller settings + the device-local TOML config (`ControllerConfig`) |
| `src/device.ts` | Physical device: self-assigned id, MQTT announce payload, tracked `Device` |
| `src/slot.ts` | Virtual slot: cloud-side settings + the assigned device (decouples logical config from hardware) |
| `src/mqtt.ts` | Provider-neutral MQTT contract: topics (`sensor`/`task`/`status`, `registration`), envelopes, desired-state |
| `src/errors.ts` | Provider-neutral application errors (status-code carrying) |
| `src/validate.ts` | Zod parse helpers |
| `src/mod.ts` | Barrel export |
| `scripts/generate.ts` | Zod → JSON Schema → Pydantic generator |
| `schema/airalert.schema.json` | Generated JSON Schema (committed) |

## MQTT contract at a glance

```
controller  --(publish  <id>/sensor)-->  cloud     payload: DataAirQuality
cloud       --(publish  <id>/task)---->  controller payload: TaskCommand { name, data? }
```

The cloud ingest worker subscribes to `+/sensor` to receive measurements from
every controller (the provider-neutral equivalent of the former AWS IoT rule
`SELECT topic() as id, * as data FROM '+/sensor'`).

## Regenerating types for Python

```bash
deno task gen:types      # from the repo root
```

This writes `schema/airalert.schema.json` and
`../controller/rpi/app/src/generated/models.py`. The Python step needs
`datamodel-code-generator` (`pip install datamodel-code-generator`); the JSON
Schema step has no external dependency.

> Both generated artifacts are committed, so the controller works without
> running the generator. Re-run it whenever you change a schema.
