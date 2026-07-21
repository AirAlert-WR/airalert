# hardware/esp32/app — ESP32-C3/C6 controller (no_std, Embassy)

Bare-metal firmware target sharing the **exact same** `airalert-controller-core`
as the Raspberry Pi target — the generated MQTT wire types, the registration
contract, and the sensor abstraction. One core, two runtimes.

- **Chip:** ESP32-**C3/C6** (RISC-V, `riscv32imc-unknown-none-elf`) — native
  upstream Rust, **no vendor toolchain fork** (the Xtensa ESP32 would need one).
- **Runtime:** `esp-hal` + Embassy async; `esp-alloc` provides the heap `core`
  needs for `alloc`.
- **Serialization:** `serde-json-core` (no_std) on the same derived `serde`
  impls the Pi target uses.

It is **excluded from the host Cargo workspace** (it only builds for its bare
metal target) and driven via xtask:

```bash
cargo xtask esp32 build [--release]   # build the firmware (supplies --target + linker)
cargo xtask esp32 flash               # espflash the ELF to a connected board
# or: nix run .#esp32-build
```

## Status

Wired: the device loop — announce + periodic measurement, built and serialized
through `core`, logged over the serial console. **Next:** Wi-Fi (`esp-wifi`) +
MQTT (`embassy-net` + `rust-mqtt`) for the real uplink, and a device id persisted
in NVS flash (self-assign on first boot). The mock sensor runs today; real esp-hal
I2C/UART drivers implement the same `core::sensor::Sensor` trait as the Pi ones.
