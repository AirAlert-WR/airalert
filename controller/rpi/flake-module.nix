# rpi target — toolchain + uniform apps (run · mock · selftest · image).
#
# Nix is deliberately thin here: it only provides the language-agnostic access
# method from controller/contract.md. The controller runs on uv/Python and the
# image is built by Buildroot; these apps just wrap them so every target is
# driven identically (`nix run .#rpi`, `nix build`/`nix run .#rpi-image`).
{ pkgs }:
let
  appDir = "controller/rpi/app";

  runApp = name: extraArgs: pkgs.writeShellApplication {
    inherit name;
    runtimeInputs = [ pkgs.uv pkgs.git pkgs.python311 ];
    text = ''
      root=$(git rev-parse --show-toplevel)
      cd "$root/${appDir}"
      exec uv run python main.py ${extraArgs} "$@"
    '';
  };

  runController = runApp "airalert-rpi" "";
  runMock = runApp "airalert-rpi-mock" "--mock";
  runSelftest = runApp "airalert-rpi-selftest" "--selftest";

  # Image build orchestration — delegates to image/build.sh (pure Buildroot).
  buildImage = pkgs.writeShellApplication {
    name = "airalert-rpi-image";
    runtimeInputs = with pkgs; [ git gnumake wget which gcc ncurses file cpio unzip rsync bc perl ];
    text = ''
      root=$(git rev-parse --show-toplevel)
      exec "$root/controller/rpi/image/build.sh" "$@"
    '';
  };
in
{
  apps = {
    rpi = { type = "app"; program = "${runController}/bin/airalert-rpi"; };
    rpi-mock = { type = "app"; program = "${runMock}/bin/airalert-rpi-mock"; };
    rpi-selftest = { type = "app"; program = "${runSelftest}/bin/airalert-rpi-selftest"; };
    rpi-image = { type = "app"; program = "${buildImage}/bin/airalert-rpi-image"; };
  };
}
