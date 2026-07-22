# controller module

The device firmware, expressed as a module **contract** — not a Pulumi deploy.

## build ≠ deploy

The controller is a Rust Cargo workspace at [`controller/`](../../controller/)
(core + `hardware/{rpi,esp32}` + `xtask`). It is **never built during
`pulumi up`**. Instead:

- The **Nix devshell** (`flake.nix`) provides the cross-compile toolchain.
- **`xtask`** builds each target and installs the curated artifact into
  `controller/output/` (git-ignored), named by target + features
  (`airalert-rpi-hw`, `airalert-esp32-tls-hw.elf`, …).
- The **git hooks** (`.githooks/`, activated via `core.hooksPath` by the
  devshell) refresh `output/` and run the controller tests on push — local, no
  CI server involved.

A release-time artifact store and an on-demand builder service are the intended
next step for over-the-air delivery; until then flashing is manual.

## runtime bootstrap

A device's runtime configuration is the shared `config.toml` it fetches from the
compute **api** (`GET /config/bootstrap`), built by the **broker** module from
the device MQTT endpoint + the shared registration credential. The controller
carries no per-device secrets — it self-announces and waits to be assigned a
slot (the registration model).

## contract

[`module.ts`](./module.ts) holds the neutral contract: the hardware **target
registry** (`rpi`, `esp32` — names sourced from `@airalert/shared`, "names are
data") and the `controller/output/` artifact convention. It is the single place
the cloud side refers to controller targets by; the Rust `xtask` is the build
side of the same registry. The Rust workspace itself stays at `controller/`.
