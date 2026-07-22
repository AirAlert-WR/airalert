# nix/ — thin Nix layer

Nix is **optional and thin** here. It provides two things and nothing more:

1. A **dev shell** and the uniform controller apps — root `flake.nix` +
   `controller/*/flake-module.nix`.
2. A **NixOS module** that embeds the AirAlert stack as **Podman** containers —
   this directory.

Pulumi stays the primary orchestrator. This module is the optional way to run
the same stack declaratively on a NixOS host (Docker → Podman), not a
replacement for it.

## How it stays in sync (config-as-code)

The container set is **generated** from the same Pulumi-free descriptor + image
SSOT the docker deploys draw from (`cloud/modules/podman.ts`, `cloud/modules/images.ts`):

```
cloud/modules/podman.ts (+ images.ts) ──► nix/_helpers/generate-stack.ts ──► nix/nixos/stack.generated.nix
   (images, ports, env — SSOT)          (renderer)                (oci-containers attrset)
                                                              └─► nix/nixos/config/{emqx.conf,
                                                                    kickstart.json, *.sql}
```

The EMQX and FusionAuth config files are produced by the **same builders** the
module deploys use (`buildEmqxConfig` from broker, `buildKickstart` from auth), so
there is one source of truth. Regenerate after changing the stack:

```bash
bun run nix/_helpers/generate-stack.ts
```

`stack.generated.nix` and `nixos/config/*` are committed (the module references
them as store paths).

## Using the module

```nix
{
  inputs.airalert.url = "github:mensch-pe/airalert";
  outputs = { nixpkgs, airalert, ... }: {
    nixosConfigurations.host = nixpkgs.lib.nixosSystem {
      modules = [
        airalert.nixosModules.airalert
        { services.airalert = { enable = true; openFirewall = true; }; }
      ];
    };
  };
}
```

The module enables Podman, creates the shared `airalert` network (so containers
resolve each other by name), wires the generated containers via
`virtualisation.oci-containers`, and optionally opens the published ports.

> The `api` and `ingest` images (`airalert/api:latest`, `airalert/ingest:latest`)
> are built from `cloud/modules/compute/runtime/docker/Dockerfile.*` — build and load
> them into Podman (or push to a registry the host can reach) before starting the stack.
