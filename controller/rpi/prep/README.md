# rpi/prep — cloud-side preparation (Pulumi)

The Pulumi component (`RpiPrep`) that prepares the cloud for the **rpi** target.

In the registration model an image is **generic** (no per-device build, no
per-device artifact), so prep does not publish anything to an object store.
Instead it renders — as config-as-code — the single, per-**instance**
provisioning env that points every device at this cloud:

```
AIRALERT_CONFIG_URL="https://<deployed-api>"
AIRALERT_BOOTSTRAP_TOKEN="…"   # optional
```

On first boot a device reads this from its boot partition and fetches the shared
broker bootstrap `config.toml` (see `../image`), then self-registers.

## Wiring

`RpiPrep` derives the env purely from the deployed API URL, so it has no cloud
resources of its own and works on every platform. In the platform program:

```ts
import { RpiPrep } from "../controller/rpi/prep/index.ts";

const prep = new RpiPrep("rpi", { apiUrl: compute.apiUrl });
export const rpiProvisionEnv = prep.provisionEnv;
```

Then materialise the file for flashing:

```bash
pulumi stack output rpiProvisionEnv > airalert-provision.env
```

The pure renderer (`buildProvisionEnv` in `provision.ts`) can also be called
directly, mirroring `services/docker/bootstrap.ts`.
