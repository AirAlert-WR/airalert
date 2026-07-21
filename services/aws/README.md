# services/aws

The **AWS platform's runtime** — the adapters + Lambda entrypoints that map AWS
services to the shared `@airalert/core` handlers. The handlers are identical to
the docker path; only the adapters differ.

| File | Role |
|------|------|
| `api.ts` | API Gateway proxy Lambda; path-routes to the core handlers (auth = Cognito authorizer on the gateway) |
| `ingest.ts` | IoT-rule Lambda; `handleMeasurement` then re-triggers `<id>/task` via IoT Data plane |
| `adapters/dynamo.ts` | `Datastore` over DynamoDB |
| `adapters/s3.ts` | `ObjectStore` over S3 |
| `adapters/iot-provisioner.ts` | `DeviceProvisioner`: IoT Thing + X.509 cert + mutual-TLS `config.toml` |
| `config.ts` | env configuration (table names, bucket, IoT thing type/policy) |
| `build.ts` | esbuild bundler → `dist/aws/<name>/index.mjs` |

These run on the **Node.js Lambda runtime** (not Deno). Bundle them before
deploying the aws platform:

```bash
deno task build:aws        # writes dist/aws/{api,ingest}/index.mjs
pulumi config set airalert:platform aws
pulumi config set airalert:awsRegion eu-central-1
pulumi up
```

> Static verification only in this repo (no AWS account): `tsc --strict` against
> aws-sdk v3 / `@pulumi/aws`. Deploy + end-to-end runs on a real AWS account.
