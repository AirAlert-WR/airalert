# hardware/rpi/app — Raspberry Pi controller (std)

The Raspberry Pi target of the controller workspace. Implements the shared
registration model over `airalert-controller-core` (the `no_std` core) with a
`std` stack: rumqttc for MQTT, serial/I2C sensor drivers, `std::fs` for the
device id. Same uniform interface as every target (see `controller/contract.md`).

## Type-sync

Wire types are **not** generated here — they come from `core`, which compiles
them from `shared/schema/airalert.controller.schema.json` via typify at build
time (`core/build.rs`, rewritten to `no_std`). One source of truth shared with
the esp32 target.

## Run

```bash
cargo xtask rpi selftest            # one measurement cycle as JSON, no broker
cargo xtask rpi run -- --mock       # dummy sensors, connect + register
cargo xtask rpi run -- --config config.toml
# or the flake apps: nix run .#rpi-selftest / nix run .#rpi -- --mock
```

Uniform flags: `--config <path>`, `--mock`, `--selftest`, plus `--device-id-file`.

## Sensors

The mock sensor (from `core`) is always available. The `rpi` feature adds the
real hardware drivers implementing `core`'s `Sensor` trait:

- **SDS011** (PM2.5 / PM10) over USB serial (`/dev/ttyUSB0`) — reads the sensor's
  10-byte report frames.
- **SCD41** (CO2 / temperature / humidity) over I2C (`/dev/i2c-1`) — single-shot
  measurements via the `scd4x` crate.

```bash
cargo xtask rpi build --hw          # real drivers (--features rpi)
cargo xtask rpi build               # mock — runs anywhere
```

With the drivers enabled and without `--mock`, hardware is used and falls back to
the mock if init fails. The Pi image (`../image`) builds with this feature.
