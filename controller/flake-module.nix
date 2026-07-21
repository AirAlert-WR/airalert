# Controller apps — uniform access method via `xtask` (see contract.md).
# Nix stays thin: it wraps `cargo xtask`, which selects the target and supplies
# the matching cargo invocation (--target/features). The controller is one Rust
# workspace (core + hardware/rpi + hardware/esp32 + xtask).
{ pkgs }:
let
  xtask = name: sub: pkgs.writeShellApplication {
    inherit name;
    runtimeInputs = with pkgs; [ cargo rustc git ];
    text = ''
      root=$(git rev-parse --show-toplevel)
      cd "$root/controller"
      exec cargo run -q -p xtask -- ${sub} "$@"
    '';
  };
in
{
  apps = {
    rpi = { type = "app"; program = "${xtask "airalert-rpi" "rpi run --"}/bin/airalert-rpi"; };
    rpi-selftest = { type = "app"; program = "${xtask "airalert-rpi-selftest" "rpi selftest"}/bin/airalert-rpi-selftest"; };
    rpi-image = { type = "app"; program = "${xtask "airalert-rpi-image" "rpi image"}/bin/airalert-rpi-image"; };
    esp32-build = { type = "app"; program = "${xtask "airalert-esp32-build" "esp32 build"}/bin/airalert-esp32-build"; };
  };
}
