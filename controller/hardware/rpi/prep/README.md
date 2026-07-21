# hardware/rpi/prep — cloud-side preparation (Pulumi)

The `RpiPrep` Pulumi component + `buildProvisionEnv` renderer that produce, as
config-as-code, the per-**instance** provisioning env every generic image reads
on first boot (config URL + optional bootstrap token):

```
AIRALERT_CONFIG_URL="https://<deployed-api>"
AIRALERT_BOOTSTRAP_TOKEN="…"   # optional
```

The device reads this from its boot partition, fetches the shared broker
bootstrap `config.toml` (see `../image`), then self-registers. It has no cloud
resources of its own — the env is derived purely from the deployed API URL — so
it works on every platform.

The provisioning env is target-agnostic, so the esp32 target reuses this same
component.

## Wiring

```ts
import { RpiPrep } from "../controller/hardware/rpi/prep/index.ts";

const prep = new RpiPrep("rpi", { apiUrl: compute.apiUrl });
export const rpiProvisionEnv = prep.provisionEnv;
```

```bash
pulumi stack output rpiProvisionEnv > airalert-provision.env
```
