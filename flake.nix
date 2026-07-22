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
        controller = import ./controller/flake-module.nix { inherit pkgs; };
      in
      {
        # Reproducible toolchain for the whole monorepo (Deno/Bun/uv/Node/Rust).
        devShells.default = pkgs.mkShell {
          packages = with pkgs; [ deno bun uv nodejs_22 cargo rustc git ];
          shellHook = ''
            # Activate the versioned local git hooks (build/sync on push) — no CI.
            git config core.hooksPath .githooks 2>/dev/null || true
            echo "AirAlert devshell — deno / bun / uv / node / cargo ready (git hooks: .githooks)"
          '';
        };

        # Uniform controller access method (see controller/contract.md).
        #   nix run .#rpi -- --mock        run the Pi controller
        #   nix run .#rpi-selftest         one local measurement cycle
        #   nix run .#rpi-image            build the Buildroot SD image
        #   nix run .#esp32-build          build the ESP32-C3/C6 firmware
        apps = controller.apps;
      })) // {
      # Optional NixOS embedding of the Podman stack Pulumi produces (thin).
      #   imports = [ airalert.nixosModules.airalert ];
      #   services.airalert.enable = true;
      nixosModules.airalert = ./nix/nixos/airalert.nix;
      nixosModules.default = self.nixosModules.airalert;
    };
}
