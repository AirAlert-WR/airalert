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

## Sensors

The mock sensor is always available. The `rpi` feature adds the real hardware
drivers implementing the same `Sensor` trait:

- **SDS011** (PM2.5 / PM10) over USB serial (`/dev/ttyUSB0`) — reads the sensor's
  10-byte report frames.
- **SCD41** (CO2 / temperature / humidity) over I2C (`/dev/i2c-1`) — single-shot
  measurements via the `scd4x` crate.

```bash
cargo build --features rpi        # real drivers (host-compilable, runs on the Pi)
cargo run                          # mock (no feature) — runs anywhere
```

With `--features rpi` and without `--mock`, hardware is used and falls back to
the mock if init fails. The Pi image (`../image`) builds with this feature.

## Status

Implemented: self-assigned device id, MQTT announce + retained online/offline
(last will), task-triggered measurements, TOML broker-bootstrap config,
generated wire models, mock **and** real SDS011/SCD41 drivers. This is the full
controller behaviour in Rust — the gradual migration off Python can proceed.
