# controller

The device side of AirAlert. Each subdirectory is a **controller target** — a
self-contained substack with its own language/toolchain but a **uniform external
interface** (see [`contract.md`](contract.md)).

| Target | Language | Notes |
|--------|----------|-------|
| [`rpi/`](rpi) | Python (uv) | Raspberry Pi — SDS011 + SCD41 sensors over MQTT |

Run any target the same way (language-agnostic, via Nix):

```bash
nix run .#rpi -- --selftest     # local sensor self-test, no cloud
nix run .#rpi -- --mock         # dummy sensors, connect to the broker
nix build .#rpi-image           # build the flashable image
```

New targets (e.g. an ESP32 or a different SBC) follow the same layout and
contract, so nothing else in the monorepo has to change.
