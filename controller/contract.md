# Controller target contract

Each subdirectory of `controller/` (e.g. `rpi/`) is a **controller target** — a
self-contained substack of the monorepo, possibly in its own language, with its
own toolchain. Targets differ inside but expose the **same external interface**,
so the cloud and tooling treat every target identically.

## Layout (every target)

```
controller/<target>/
├── app/               # the program (any language) + its toolchain
├── prep/              # cloud-side preparation (Pulumi component for this target)
├── image/             # deployable OS image build (Nix)
└── flake-module.nix   # the target's toolchain + apps (run · mock · image)
```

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

A built image is generic (program baked in). On first boot the device fetches
**its own** `config.toml` from the cloud by id, so images are not rebuilt per
controller. The frontend therefore offers, per registered controller, either the
raw config archive or a ready-to-flash image for the selected target.
