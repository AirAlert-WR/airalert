# AirAlert — dev instance

A standalone [Pulumi](https://www.pulumi.com/) project that deploys AirAlert by
consuming the **collection** (`@airalert/cloud`) through its public API. It is
the reference shape for _any_ instance — in this repo or an external one.

## What an instance owns

Only the **topology**: which platform each module runs on, plus its params and
secret _references_. That's the whole of `index.ts`:

```ts
import { composeStack, type InstanceConfig } from "@airalert/cloud";

const instance: InstanceConfig = {
    platforms: { default: "docker" },
};

const outputs = composeStack(instance);
export const apiUrl = outputs.apiUrl;
// … re-export the rest of the stack outputs
```

The collection owns the **wiring** (platform resolution, cross-module constraint
validation, ComponentResource construction). The instance never imports a module
internal or a relative path into `cloud/` — it sees `@airalert/cloud` and nothing
else. That is the package boundary (Grundgesetz G1).

## Run it

```sh
bun install
pulumi stack init dev
pulumi preview
pulumi up
```

## An external instance

An instance in its own repository is identical, except it pulls the collection as
a git dependency instead of a workspace sibling. Only `package.json` changes:

```jsonc
{
  "dependencies": {
    // this repo (monorepo sibling):
    "@airalert/cloud": "file:../../cloud",
    // an external repo (git dependency, pin a tag/commit):
    "@airalert/cloud": "git+https://github.com/mensch-pe/airalert.git#<tag>&path:/cloud"
  }
}
```

`index.ts`, `Pulumi.yaml` and `tsconfig.json` are unchanged. The instance stays
on the public API, so a collection release it pins to keeps composing the same
way — the point of the boundary.

## Why it also lives in the monorepo

`cloud/stack.ts` is the in-repo dev entry and does the same thing (reads Pulumi
config into an `InstanceConfig`, calls `composeStack`). `instances/dev` exists to
prove the API is genuinely instance-agnostic: the collection has no path back
into any instance, so an external consumer is a first-class citizen, not an
afterthought.
