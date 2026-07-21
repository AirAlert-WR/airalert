# @airalert/core

The **platform-agnostic domain**. No HTTP framework, database driver or cloud
SDK appears here — only ports and the business logic that depends on them.

| File | Contents |
|------|----------|
| `ports.ts` | `Datastore`, `ObjectStore` interfaces + record types; the `Services` bundle |
| `credentials.ts` | device/service broker-credential hashing (`sha256(salt‖pw)`) |
| `config_archive.ts` | build the per-session device `config.toml` archive (shared `ControllerConfig` shape) |
| `handlers/controllers.ts` | controller CRUD (register/get/update/delete) |
| `handlers/data.ts` | reference values + time-aligned measurement queries |
| `handlers/ingest.ts` | measurement decision logic (authorize → validate → store → re-trigger) |
| `handlers/data_time.ts` | pure time-segment / nearest-value helpers |

Handlers take a `Services` bundle (the ports) plus injected `now`/`nowISO` for
determinism, so they are unit-testable with in-memory fakes — see
`handlers/handlers_test.ts`. Each platform (docker now, AWS next) provides the
concrete adapters and a thin entrypoint that maps its native transport to these
handlers.

```bash
deno task test      # runs the core tests
```
