# rpi-rs/image — deployable OS image build (Buildroot, Rust)

Builds a **very small**, flashable Raspberry Pi image with the Rust controller
baked in as a single static binary — no language runtime on the target. Same
Buildroot approach as the Python target (`../../rpi/image`), orchestrated by Nix
(`nix run .#rpi-rs-image`); the image itself is pure Buildroot.

## Layout (BR2_EXTERNAL tree)

```
image/
├── external.desc / external.mk / Config.in   # BR2_EXTERNAL registration (AIRALERTRS)
├── configs/airalert_rpi_rs_defconfig         # aarch64, no Python — wget for the config fetch
├── package/airalert-rs/                       # cargo-package: builds app/ -> /usr/bin/airalert-rpi-rs
├── board/airalert/rpi-rs/
│   ├── config.txt / post-build.sh
│   └── rootfs-overlay/
│       ├── etc/init.d/S97airalert-provision  # first-boot config fetch (wget)
│       ├── etc/init.d/S98airalert-rs         # start the binary
│       └── usr/local/bin/airalert-provision.sh
└── build.sh
```

## Why smaller

The Python image ships CPython plus paho/pydantic; this one ships a single
static Rust binary. The rootfs is correspondingly minimal (128 MB vs 256 MB
starting point), which is the payoff of the gradual Rust migration.

## First-boot provisioning

Identical model to the Python target (registration model): the image is generic
(no id, no per-device config). On first boot `airalert-provision.sh` keeps a
pre-flashed `config.toml` or fetches the shared broker bootstrap from
`AIRALERT_CONFIG_URL/config/bootstrap` (via `wget`, using the bootstrap token in
`/boot/airalert-provision.env` produced by `../prep`). Then the controller
self-assigns an id and registers. See `controller/contract.md`.

## Build

```bash
nix run .#rpi-rs-image       # via the flake
./build.sh                   # or directly (clones a pinned Buildroot)
```

Output: `.buildroot/output/images/sdcard.img`.

> Requires a Linux build host with Buildroot prerequisites and a Rust toolchain
> for cross-compilation. Pin an exact kernel commit before a release build.
> Authored here; built on a Buildroot-capable machine.
