# Controller target contract

Each subdirectory of `controller/` is a **controller target** — a self-contained
substack of the monorepo, possibly in its own language, with its own toolchain.
Targets differ inside but expose the **same external interface**, so the cloud
and tooling treat every target identically.

Current targets: `rpi/` (Python) and `rpi-rs/` (Rust base). Both run the same
registration model and share the generated wire types; the Rust base takes over
from Python gradually (path A).

## Layout (every target)

```
controller/<target>/
├── app/               # the program (any language) + its toolchain
├── prep/              # cloud-side preparation (Pulumi component for this target)
├── image/             # deployable OS image build (Buildroot; Nix orchestrates)
└── flake-module.nix   # the target's toolchain + apps (run · mock · image)
```

Nix stays **thin**: it provides the uniform access method (a dev shell + the
apps below) and orchestrates the image build, but the image itself is pure
Buildroot and the cloud stays Pulumi. See the root `flake.nix`.

## Uniform external interface

Regardless of language, a target is driven the same way — via its Nix flake
apps (the language-agnostic access method):

| Access | Meaning |
|--------|---------|
| `nix run .#<target> -- [flags]` | run the controller program |
| `nix build .#<target>-image` | build the deployable OS image |

The program itself accepts these **uniform flags**:

| Flag | Meaning |
|------|---------|
| `--config <path>` | path to the controller config (`config.toml`, the shared `ControllerConfig` shape) |
| `--mock` | force dummy sensors — no measuring hardware required |
| `--selftest` | run one local measurement cycle, print the result as JSON, exit `0`; **no cloud/broker connection** (implies `--mock`) |

`--selftest` is the uniform way to exercise a target's core functionality
locally, in CI, or from another language, without any infrastructure.

## Config delivery (first-boot fetch)

A built image is generic (program baked in, **no device id, no per-device
config**), so it is identical for every controller. On first boot the device
fetches the **shared broker bootstrap** `config.toml` from the cloud (host/port
+ the shared registration credential), then **self-assigns a device id**,
announces itself over MQTT and waits to be assigned to a slot (registration
model). The per-instance fetch URL is provided by `prep` as a small
`airalert-provision.env` on the boot partition; a pre-flashed `config.toml` is
honoured as-is.
