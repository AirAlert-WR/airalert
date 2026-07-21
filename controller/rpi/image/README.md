# rpi/image — deployable OS image build (Buildroot)

Builds a **tiny**, flashable Raspberry Pi image with the controller baked in,
using [Buildroot](https://buildroot.org/) (BusyBox init, no systemd). Nix only
*orchestrates* the build (`nix run .#rpi-image`); the image itself is pure
Buildroot, so it stays minimal.

## Layout (BR2_EXTERNAL tree)

```
image/
├── external.desc / external.mk / Config.in   # BR2_EXTERNAL registration
├── configs/airalert_rpi_defconfig            # the image config (aarch64, RPi 3/4/Zero 2 W)
├── package/airalert-controller/              # installs app/ under /opt/airalert
├── board/airalert/rpi/
│   ├── config.txt                            # RPi firmware config (64-bit, headless)
│   ├── post-build.sh                         # fix exec bits on the overlay scripts
│   └── rootfs-overlay/
│       ├── etc/init.d/S97airalert-provision  # first-boot config fetch
│       ├── etc/init.d/S98airalert            # start the controller
│       └── usr/local/bin/airalert-provision.sh + airalert-fetch-config.py
└── build.sh                                  # clone + configure + build wrapper
```

## Generic image + first-boot provisioning (registration model)

The image carries **no device id and no per-device config** — it is identical
for every controller. On first boot:

1. `S97airalert-provision` runs `airalert-provision.sh`. If a `config.toml` was
   pre-flashed it keeps it; otherwise it reads `/boot/airalert-provision.env`
   (produced by `../prep`) and fetches the **shared broker bootstrap**
   `config.toml` from `AIRALERT_CONFIG_URL/config/bootstrap`. A stamp file
   prevents refetching on later boots.
2. `S98airalert` starts the controller, which **self-assigns a device id**,
   announces itself over MQTT and waits to be assigned to a slot in the cloud.

`airalert-provision.env` (drop on the FAT boot partition, or let `prep` bake it):

```sh
AIRALERT_CONFIG_URL="https://cloud.example.org"
AIRALERT_BOOTSTRAP_TOKEN="…"   # optional bearer for the device-facing endpoint
```

> The fetch targets `…/config/bootstrap`, which accepts **either** the shared
> `AIRALERT_BOOTSTRAP_TOKEN` (device first-boot) **or** operator OIDC (frontend
> download). `prep` bakes the token into `airalert-provision.env`. Pre-flashing
> a `config.toml` still works — the provisioner keeps it as-is.

## Build

```bash
nix run .#rpi-image          # via the flake (recommended)
# or directly:
./build.sh                   # clones a pinned Buildroot, then builds
```

Output: `.buildroot/output/images/sdcard.img`.

> Requires a Linux build host with the usual Buildroot prerequisites. Pin an
> exact kernel commit (`BR2_LINUX_KERNEL_CUSTOM_REPO_VERSION`) before a release
> build. Authored here; built on a Buildroot-capable machine.
