# controller

The device side of AirAlert — **one Rust workspace**: a shared `no_std` `core`
(the common factors) plus one binary crate per hardware target under
`hardware/`, all driven through a uniform interface (see
[`contract.md`](contract.md)).

| Crate | Target | Notes |
|-------|--------|-------|
| `core/` | — | no_std: generated wire types, MQTT contract, sensor trait |
| [`hardware/rpi/`](hardware/rpi) | Raspberry Pi (std) | SDS011 + SCD41 over MQTT; Buildroot image |
| [`hardware/esp32/`](hardware/esp32) | ESP32-C3/C6 (no_std/Embassy) | riscv32imc — native Rust |
| `xtask/` | — | build/image front-end |

Drive any target the same way via `xtask` (or the matching flake app):

```bash
cargo xtask rpi selftest        # local sensor self-test, no cloud
cargo xtask rpi run -- --mock   # dummy sensors, connect to the broker
cargo xtask rpi image           # build the flashable Buildroot image
cargo xtask esp32 build         # build the ESP32 firmware
# equivalently: nix run .#rpi-selftest / .#rpi-image / .#esp32-build
```

New targets follow the same layout and contract (implement `core`'s traits,
add an `xtask` arm), so nothing else in the monorepo has to change.
