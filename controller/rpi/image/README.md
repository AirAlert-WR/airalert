# rpi/image — deployable image build (Nix)

Builds a flashable Raspberry-Pi-OS-Lite image with the controller program baked
in (as a systemd service). Uses `nixos-generators` (an `sd-aarch64` image).

The image is **generic**: on first boot the device fetches its own `config.toml`
from the cloud by id (see `controller/contract.md`), so images are not rebuilt
per controller.

Built via the target's flake app:

```bash
nix build .#rpi-image
```

> Requires a Nix builder (and cross/emulation for aarch64). Authored here;
> evaluated/built on a Nix machine.
