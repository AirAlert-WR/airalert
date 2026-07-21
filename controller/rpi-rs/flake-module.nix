# rpi-rs target — toolchain + uniform apps (run · mock · selftest · image).
#
# The Rust base sharing the uniform access method (contract.md). Nix stays thin:
# it wraps cargo so `nix run .#rpi-rs` mirrors `nix run .#rpi`, and delegates the
# image build to Buildroot (image/build.sh, a cargo-package rootfs).
{ pkgs }:
let
  appDir = "controller/rpi-rs/app";

  runApp = name: extraArgs: pkgs.writeShellApplication {
    inherit name;
    runtimeInputs = with pkgs; [ cargo rustc git ];
    text = ''
      root=$(git rev-parse --show-toplevel)
      cd "$root/${appDir}"
      exec cargo run --quiet -- ${extraArgs} "$@"
    '';
  };

  runController = runApp "airalert-rpi-rs" "";
  runMock = runApp "airalert-rpi-rs-mock" "--mock";
  runSelftest = runApp "airalert-rpi-rs-selftest" "--selftest";

  buildImage = pkgs.writeShellApplication {
    name = "airalert-rpi-rs-image";
    runtimeInputs = with pkgs; [ git gnumake wget which gcc ncurses file cpio unzip rsync bc perl cargo rustc ];
    text = ''
      root=$(git rev-parse --show-toplevel)
      exec "$root/controller/rpi-rs/image/build.sh" "$@"
    '';
  };
in
{
  apps = {
    rpi-rs = { type = "app"; program = "${runController}/bin/airalert-rpi-rs"; };
    rpi-rs-mock = { type = "app"; program = "${runMock}/bin/airalert-rpi-rs-mock"; };
    rpi-rs-selftest = { type = "app"; program = "${runSelftest}/bin/airalert-rpi-rs-selftest"; };
    rpi-rs-image = { type = "app"; program = "${buildImage}/bin/airalert-rpi-rs-image"; };
  };
}
