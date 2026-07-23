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

## Uplink

Full registration-model uplink is wired:

- **Wi-Fi** via `esp-wifi` + `embassy-net` (STA, DHCP, DNS). Credentials — and
  the broker endpoint + MQTT account — come from the device's **NVS runtime
  config** (see *Runtime config*), since the device needs Wi-Fi before it has a
  network to fetch config over.
- **MQTT** via `rust-mqtt`: connect with the device id as client id and the
  shared registration credential, announce on `registration`, retained
  online/offline status (offline via the MQTT last will), subscribe to
  `<id>/task`, publish measurements on `<id>/sensor`. A dropped connection
  restarts the session.
- **Device id** from the **eFuse MAC** — inherently stable and unique, so no NVS
  flash writes are needed (`air-<mac>`).

## Runtime config (NVS)

**One firmware, configured at runtime.** The device reads its Wi-Fi credentials,
broker endpoint and MQTT account from an **NVS/flash blob** at boot — nothing is
baked into the binary. Provision each device (or re-point it at another broker)
without rebuilding:

```bash
cargo xtask esp32 build --release                                # build once
cargo xtask esp32 provision --ssid home --broker broker.a.local  # per device
#   → writes _output/esp32-nvs.bin and prints:
#     espflash write-bin 0x9000 _output/esp32-nvs.bin
```

`provision` accepts `--psk`, `--mqtt-user`, `--mqtt-pass`, `--out` and `--verify`
(broker is `host` or `host:port`). The blob uses the shared
`core::device_config` wire format — the provisioner writes exactly what the
firmware reads (`nvs.rs`), no second implementation to drift. `NVS_OFFSET`
(`0x9000`) must be a free flash region per the device's partition table.

When the flash is blank the firmware falls back to the compile-time `config.rs`
values **only** with the `dev-fallback` feature (on by default — for dev, CI and
QEMU), overridable at build time:

```bash
WIFI_SSID=… WIFI_PASSWORD=… BROKER_HOST=cloud.local \
  cargo xtask esp32 build --release          # dev-fallback defaults, no NVS
```

Building `--no-default-features` drops the fallback: a blank flash then waits for
provisioning (or the `provisioning` SoftAP portal), so a production image never
silently ships dev credentials.

## Sensors

The mock sensor (from `core`) runs by default. The `esp32-sensors` feature adds
real esp-hal drivers implementing the same `core::sensor::Sensor` trait as the Pi:

- **SCD41** (CO2/temp/humidity) over I2C0 (SDA=GPIO8, SCL=GPIO9), periodic mode.
- **SDS011** (PM2.5/PM10) over UART1 (RX=GPIO20, TX=GPIO21).

```bash
cargo xtask esp32 build --release --hw   # real sensors
cargo xtask esp32 build --release        # mock
```

Adjust the pins in `sensors.rs` for your board.

## TLS

The `tls` feature connects to the broker over TLS 1.3 (`embedded-tls`, no_std)
on port 8883:

```bash
cargo xtask esp32 build --release --tls          # TLS
cargo xtask esp32 build --release --tls --hw     # TLS + real sensors
```

The esp32 hardware RNG (a true RNG while the radio is active) drives the
handshake. Server-certificate verification is currently `NoVerify` (embedded-tls
lacks a no_std cert-chain verifier) — treat it as encryption without
authentication until a pinned CA is added.

## SoftAP setup portal

The firmware always reads its config from NVS (see *Runtime config*). The
`provisioning` feature adds an on-device alternative to `xtask provision`: when
NVS is blank it brings up a **SoftAP setup portal** ("airalert-setup"), serves a
small form at `http://192.168.4.1/` (SSID, password, broker), writes the
submitted config to NVS in the same `core::device_config` format, and reboots
into station mode:

```bash
cargo xtask esp32 build --release --provision
```

The portal is intentionally minimal (open AP, no URL-decoding/captive redirect) —
enough for a one-off local setup; the broker/MQTT fields default to the shared
dev credentials when left blank.

## Feature matrix

| Feature | Effect |
|---------|--------|
| `dev-fallback` *(default)* | blank NVS falls back to the compile-time `config.rs` values (dev/CI/QEMU) |
| `esp32-sensors` | real SCD41 (I2C) + SDS011 (UART) instead of the mock |
| `tls` | TLS 1.3 to the broker (port 8883) |
| `provisioning` | SoftAP setup portal when NVS is blank |

All compose (`--hw --tls --provision`); `--no-default-features` drops the dev
fallback for production images. Runtime config from NVS is always on.
