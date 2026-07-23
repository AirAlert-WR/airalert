# Controller contract

The controller is **one Rust workspace**: a shared, `no_std` **`core`** (the
common factors) plus one binary crate per **hardware target** under `hardware/`.
Targets differ inside but expose the **same external interface**, so the cloud
and tooling treat every target identically.

## Layout

```
controller/                 # Cargo workspace
├── core/                    # no_std + alloc — generated wire types, MQTT
│                            #   contract, sensor abstraction (shared by all targets)
├── hardware/
│   ├── rpi/                 # Raspberry Pi target (std: rumqttc + serial/I2C drivers)
│   │   ├── app/             #   the crate
│   │   ├── image/           #   Buildroot SD-image (cargo-package → static binary)
│   │   └── prep/            #   cloud-side provisioning (Pulumi)
│   └── esp32/               # ESP32-C3/C6 target (no_std + Embassy, riscv32imc)
└── xtask/                   # build/image front-end (`cargo xtask <target> <action>`)
```

Why a workspace and not one feature-toggled crate: `rpi` is `std`, `esp32` is
`#![no_std]`/`#![no_main]` with its own `--target` and toolchain — they cannot be
the same binary crate. `core` is `no_std` so **both** targets share it.

## Selecting a target (`xtask`)

A target is chosen through `xtask`, which supplies the matching cargo invocation
(`--target`, features) and packaging:

| Command | Meaning |
|---------|---------|
| `cargo xtask rpi run [-- <flags>]` | run the Pi controller (host) |
| `cargo xtask rpi selftest` | one local measurement cycle |
| `cargo xtask rpi build [--release] [--hw]` | build (`--hw` = real sensors) |
| `cargo xtask rpi image` | build the Buildroot SD image |
| `cargo xtask esp32 build [--release]` | build the ESP32-C3/C6 firmware |
| `cargo xtask esp32 provision --ssid <s> --broker <host[:port]>` | write the device's NVS runtime config (Wi-Fi + broker) |
| `cargo xtask esp32 flash` | flash via espflash |

The same apps are exposed through the flake (`nix run .#rpi`, `.#rpi-selftest`,
`.#rpi-image`, `.#esp32-build`). Nix stays thin — it wraps `xtask`; the images
are pure Buildroot/espflash and the cloud stays Pulumi.

## Uniform flags

Every target's program accepts:

| Flag | Meaning |
|------|---------|
| `--config <path>` | path to the broker-bootstrap `config.toml` |
| `--mock` | force dummy sensors — no measuring hardware required |
| `--selftest` | one local measurement cycle, printed as JSON, exit `0`; no broker (implies `--mock`) |

`--selftest` is the uniform way to exercise a target locally or in CI without
any infrastructure — and it prints the identical air-quality JSON on every
target (it round-trips through the shared generated model).

## Type-sync

`core/build.rs` compiles the shared controller JSON schema
(`shared/schema/airalert.controller.schema.json`) into `no_std` Rust wire types
with typify — the same language-neutral artifact the cloud's Zod SSOT produces.
One source of truth, every target.

## Config delivery (first-boot fetch)

A built image is generic (program baked in, **no device id, no per-device
config**), identical for every controller. On first boot the device fetches the
**shared broker bootstrap** `config.toml` from the cloud, then **self-assigns a
device id**, announces itself over MQTT and waits to be assigned to a slot
(registration model). The per-instance fetch URL is provided by `prep` as a small
`airalert-provision.env` on the boot partition; a pre-flashed `config.toml` is
honoured as-is.

### ESP32: runtime config from NVS

The ESP32 needs Wi-Fi credentials *before* it has a network, so it cannot fetch
`config.toml` over HTTP like the Pi. Instead it reads its **runtime config**
(Wi-Fi SSID/PSK, broker host/port, MQTT account) from an **NVS/flash blob** at
boot. One firmware image serves every device — it is configured, not rebuilt:

```bash
cargo xtask esp32 build --release                                   # one image
cargo xtask esp32 provision --ssid home --broker broker.a.local     # per device
#   → writes _output/esp32-nvs.bin;  espflash write-bin 0x9000 that file
```

The blob format is the shared `core::device_config` (one wire format, written by
the provisioner and read by the firmware — no second implementation). A blank
flash falls back to the compile-time `config.rs` values only with the
`dev-fallback` feature (on by default, for dev/CI); the `provisioning` feature
instead brings up a SoftAP setup portal. Re-provisioning NVS points the *same*
binary at a different broker — no rebuild.
