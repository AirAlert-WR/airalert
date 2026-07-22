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

  stack = import ./stack.generated.nix { configDir = cfg.configDir; };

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
