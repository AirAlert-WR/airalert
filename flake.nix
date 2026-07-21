{
  description = "AirAlert — dev shell + controller image orchestration (thin Nix layer)";

  # Nix stays optional and thin: a dev shell and the controller targets' apps.
  # The cloud is Pulumi (central); Nix does not wrap or hide it.
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-24.11";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    (flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
        rpi = import ./controller/rpi/flake-module.nix { inherit pkgs; };
        rpiRs = import ./controller/rpi-rs/flake-module.nix { inherit pkgs; };
      in
      {
        # Reproducible toolchain for the whole monorepo (Deno/Bun/uv/Python/Node/Rust).
        devShells.default = pkgs.mkShell {
          packages = with pkgs; [ deno bun uv python311 nodejs_22 cargo rustc git ];
          shellHook = ''
            echo "AirAlert devshell — deno / bun / uv / python311 / node / cargo ready"
          '';
        };

        # Uniform controller access method (see controller/contract.md).
        #   nix run .#rpi -- --mock        run the Python controller
        #   nix run .#rpi-rs -- --mock     run the Rust controller
        #   nix run .#<target>-selftest    one local measurement cycle
        #   nix run .#<target>-image       build the Buildroot SD image
        apps = rpi.apps // rpiRs.apps;
      })) // {
      # Optional NixOS embedding of the Podman stack Pulumi produces (thin).
      #   imports = [ airalert.nixosModules.airalert ];
      #   services.airalert.enable = true;
      nixosModules.airalert = ./nix/nixos/airalert.nix;
      nixosModules.default = self.nixosModules.airalert;
    };
}
