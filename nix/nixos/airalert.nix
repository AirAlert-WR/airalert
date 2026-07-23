# Thin NixOS module: embed the AirAlert stack as Podman containers.
#
# The container set is generated from the same config-as-code descriptor Pulumi
# uses (nix/_helpers/generate-stack.ts -> stack.generated.nix), so this module stays a
# thin wrapper: it enables Podman, creates the shared network, wires the
# generated containers and optionally opens the firewall. Pulumi remains the
# primary orchestrator; this is the optional NixOS embedding (Docker -> Podman).
{ config, lib, pkgs, ... }:
let
  cfg = config.services.airalert;
  network = "airalert";

  stack = import ./stack.generated.nix {
    configDir = cfg.configDir;
    secretsFile = cfg.secretsFile;
  };

  # Attach every container to the shared user-defined network so they resolve
  # each other by name (postgres, emqx, fusionauth, …).
  containers = lib.mapAttrs
    (_name: c: c // {
      extraOptions = (c.extraOptions or [ ]) ++ [ "--network=${network}" ];
    })
    stack;

  # Host ports published by the stack (the left side of each "host:container").
  publishedPorts = lib.flatten (lib.mapAttrsToList
    (_name: c: map (p: lib.toInt (builtins.head (lib.splitString ":" p))) (c.ports or [ ]))
    stack);
in
{
  options.services.airalert = {
    enable = lib.mkEnableOption "the AirAlert stack (Podman)";

    configDir = lib.mkOption {
      type = lib.types.path;
      default = ./config;
      description = "Directory holding the generated config files (emqx.conf, kickstart.json, …).";
    };

    secretsFile = lib.mkOption {
      type = lib.types.path;
      # No default on purpose (Grundgesetz G4): the stack's secret slots
      # (DATABASE_URL, MQTT_PASSWORD, REGISTRATION_PASSWORD, BOOTSTRAP_TOKEN,
      # POSTGRES_PASSWORD, DATABASE_*_PASSWORD) must be supplied as an env-file of
      # KEY=VALUE lines. In production point this at a sops-nix/agenix secret so no
      # value ever enters the Nix store; for dev, copy secrets.dev.env.sample.
      example = "config.sops.templates.\"airalert.env\".path";
      description = ''
        Env-file supplying the stack's secret slots (referenced as the containers'
        environmentFiles). Never rendered into the Nix store — provide it via
        sops-nix/agenix in production. See nix/nixos/secrets.dev.env.sample for the
        slot list and dev defaults.
      '';
    };

    openFirewall = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Open the stack's published host ports (api, mqtt, auth, dashboard) in the firewall.";
    };
  };

  config = lib.mkIf cfg.enable {
    virtualisation.podman.enable = true;
    virtualisation.oci-containers.backend = "podman";
    virtualisation.oci-containers.containers = containers;

    # Create the shared network before any container starts.
    systemd.services.airalert-network = {
      description = "AirAlert Podman network";
      wantedBy = [ "multi-user.target" ];
      before = map (n: "podman-${n}.service") (builtins.attrNames stack);
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
      };
      script = ''
        ${pkgs.podman}/bin/podman network exists ${network} \
          || ${pkgs.podman}/bin/podman network create ${network}
      '';
    };

    networking.firewall.allowedTCPPorts = lib.mkIf cfg.openFirewall publishedPorts;
  };
}
