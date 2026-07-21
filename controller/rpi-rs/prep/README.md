# rpi-rs/prep — cloud-side preparation

The `rpi-rs` target's first-boot provisioning is **identical** to the Python
target's: the image is generic and reads `airalert-provision.env` (config URL +
optional bootstrap token) from its boot partition, then fetches the shared
broker bootstrap and self-registers.

The provisioning env is target-agnostic, so this target reuses the Python
target's Pulumi component `RpiPrep` (`../../rpi/prep`) verbatim:

```ts
import { RpiPrep } from "../controller/rpi/prep/index.ts";

const prep = new RpiPrep("rpi-rs", { apiUrl: compute.apiUrl });
export const rpiProvisionEnv = prep.provisionEnv;
```

```bash
pulumi stack output rpiProvisionEnv > airalert-provision.env
```

There is nothing Rust-specific to prepare in the cloud — the difference between
the targets is entirely on the device (a static binary vs a Python runtime).
