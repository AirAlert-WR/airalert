# rpi/prep — cloud-side preparation (Pulumi)

The Pulumi component that prepares the cloud for the **rpi** target: it publishes
the built Raspberry-Pi image to the platform's object store so the frontend can
offer it for download, and exposes the resulting image URL.

Filled in together with the image build (`../image`). It plugs into the platform
object store from `infra/` — the same `ObjectStore` the config archives use — so
it works on both the docker and aws platforms.
