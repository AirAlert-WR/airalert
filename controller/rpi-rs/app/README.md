# rpi-rs/app — Rust controller base

A gradual Rust rebuild of the Python controller (`../../rpi/app`), sharing the
**same registration model** and the **same uniform interface** — so both targets
are driven identically (see `controller/contract.md`). Path A: the Rust base
runs alongside Python and takes over piece by piece.

## Type-sync (Rust)

Wire types are **generated at build time** by [`typify`](https://crates.io/crates/typify)
from `shared/schema/airalert.controller.schema.json` — the same language-neutral
artifact the Python Pydantic models come from (`deno task gen:types`). See
`build.rs`; the output is `include!`d by `src/models.rs` and never committed.

The controller-scoped schema holds only the flat MQTT wire types
(`DataAirQuality`, `DeviceAnnounce`, `TaskCommand`) — a controller never touches
cloud-only types, and flat schemas need no `$ref` resolution.

## Run

```bash
cargo run -- --selftest          # one measurement cycle as JSON, no broker
cargo run -- --mock              # dummy sensors, connect + register
cargo run -- --config config.toml
# or via the flake (uniform across targets):
nix run .#rpi-rs -- --mock
nix run .#rpi-rs-selftest
```

Uniform flags: `--config <path>`, `--mock`, `--selftest`, plus `--device-id-file`.

## Status

Implemented: self-assigned device id, MQTT announce + retained online/offline
(last will), task-triggered measurements, TOML broker-bootstrap config, mock
sensors, generated wire models. Real sensor drivers (SDS011, SCD41) will
implement the `Sensor` trait behind an `rpi` feature — the next migration step.
