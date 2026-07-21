# hardware/rpi/image — deployable OS image build (Buildroot)

Builds a **very small**, flashable Raspberry Pi image with the Rust controller
baked in as a single static binary — no language runtime on the target.
Orchestrated by `xtask` / Nix (`cargo xtask rpi image`, `nix run .#rpi-image`);
the image itself is pure Buildroot.

## Layout (BR2_EXTERNAL tree)

```
image/
├── external.desc / external.mk / Config.in   # BR2_EXTERNAL registration (AIRALERTRS)
├── configs/airalert_rpi_rs_defconfig         # aarch64, no Python — wget for the config fetch
├── package/airalert-rs/                       # cargo-package: builds app/ -> /usr/bin/airalert-rpi
├── board/airalert/rpi-rs/
│   ├── config.txt / post-build.sh
│   └── rootfs-overlay/
│       ├── etc/init.d/S97airalert-provision  # first-boot config fetch (wget)
│       ├── etc/init.d/S98airalert-rs         # start the binary
│       └── usr/local/bin/airalert-provision.sh
└── build.sh
```

## Why small

A single static Rust binary means no interpreter/runtime on the target, so the
rootfs stays minimal (~128 MB starting point) — the payoff of the all-Rust
controller.

## First-boot provisioning

Registration model: the image is generic (no id, no per-device config). On first
boot `airalert-provision.sh` keeps a
pre-flashed `config.toml` or fetches the shared broker bootstrap from
`AIRALERT_CONFIG_URL/config/bootstrap` (via `wget`, using the bootstrap token in
`/boot/airalert-provision.env` produced by `../prep`). Then the controller
self-assigns an id and registers. See `controller/contract.md`.

## Build

```bash
cargo xtask rpi image        # via xtask (or nix run .#rpi-image)
./build.sh                   # or directly (clones a pinned Buildroot)
```

Output: `.buildroot/output/images/sdcard.img`.

> Requires a Linux build host with Buildroot prerequisites and a Rust toolchain
> for cross-compilation. Pin an exact kernel commit before a release build.
> Authored here; built on a Buildroot-capable machine.
