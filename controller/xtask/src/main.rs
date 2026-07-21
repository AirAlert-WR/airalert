//! AirAlert controller build/image orchestration.
//!
//! The single build front-end: pick a hardware target and an action, and xtask
//! supplies the matching cargo invocation (`--target`, features) and packaging.
//! This is how a target is "selected" — instead of an impossible single-crate
//! `--features rpi/esp32` toggle, you run:
//!
//!   cargo xtask rpi   run [-- <args>]     # run the Pi controller (host)
//!   cargo xtask rpi   selftest            # one local measurement cycle
//!   cargo xtask rpi   build [--release] [--hw]   # --hw = real sensors (rpi feature)
//!   cargo xtask rpi   image               # build the Buildroot SD image
//!   cargo xtask esp32 build [--release] [--hw] [--tls] [--provision]
//!       # --hw = real sensors, --tls = TLS broker, --provision = Wi-Fi setup portal
//!   cargo xtask esp32 flash               # flash via espflash (needs the tool + a board)
//!
//! Bare `cargo xtask` is wired via controller/.cargo/config.toml.

use std::path::{Path, PathBuf};
use std::process::{Command, exit};

const ESP32_TARGET: &str = "riscv32imc-unknown-none-elf";

fn workspace_root() -> PathBuf {
    // xtask lives at controller/xtask; the workspace root is its parent.
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

fn run(cmd: &mut Command) -> ! {
    let status = cmd.status().unwrap_or_else(|e| fail(&format!("failed to spawn: {e}")));
    exit(status.code().unwrap_or(1));
}

fn fail(msg: &str) -> ! {
    eprintln!("xtask: {msg}\n\n{USAGE}");
    exit(2);
}

const USAGE: &str = "usage:
  cargo xtask rpi   run [-- <args>]
  cargo xtask rpi   selftest
  cargo xtask rpi   build [--release] [--hw]
  cargo xtask rpi   image
  cargo xtask esp32 build [--release]
  cargo xtask esp32 flash";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let root = workspace_root();
    match (args.first().map(String::as_str), args.get(1).map(String::as_str)) {
        (Some("rpi"), Some("run")) => {
            let mut c = cargo(&root, ["run", "-p", "airalert-controller-rpi"]);
            c.args(&args[2..]);
            run(&mut c);
        }
        (Some("rpi"), Some("selftest")) => {
            let mut c = cargo(&root, ["run", "-p", "airalert-controller-rpi", "--", "--selftest"]);
            run(&mut c);
        }
        (Some("rpi"), Some("build")) => {
            let mut c = cargo(&root, ["build", "-p", "airalert-controller-rpi"]);
            if args.iter().any(|a| a == "--release") {
                c.arg("--release");
            }
            if args.iter().any(|a| a == "--hw") {
                c.args(["--features", "rpi"]);
            }
            run(&mut c);
        }
        (Some("rpi"), Some("image")) => {
            let script = root.join("hardware/rpi/image/build.sh");
            run(Command::new("bash").arg(script));
        }
        (Some("esp32"), Some("build")) => {
            // esp32 is excluded from the host workspace (bare-metal target); build
            // it in-place with the esp linker script.
            let mut c = Command::new(env!("CARGO"));
            c.current_dir(root.join("hardware/esp32/app"))
                .env("RUSTFLAGS", "-C link-arg=-Tlinkall.x")
                .args(["build", "--target", ESP32_TARGET]);
            if args.iter().any(|a| a == "--release") {
                c.arg("--release");
            }
            let mut feats: Vec<&str> = Vec::new();
            if args.iter().any(|a| a == "--hw") {
                feats.push("esp32-sensors");
            }
            if args.iter().any(|a| a == "--tls") {
                feats.push("tls");
            }
            if args.iter().any(|a| a == "--provision") {
                feats.push("provisioning");
            }
            if !feats.is_empty() {
                c.args(["--features", &feats.join(",")]);
            }
            run(&mut c);
        }
        (Some("esp32"), Some("flash")) => {
            // Flash the built ELF; requires the espflash tool + a connected board.
            let elf = root.join(format!(
                "hardware/esp32/app/target/{ESP32_TARGET}/release/airalert-esp32"
            ));
            let mut c = Command::new("espflash");
            c.args(["flash", "--monitor", "--chip", "esp32c3"]).arg(elf);
            run(&mut c);
        }
        _ => fail("unknown command"),
    }
}

fn cargo<const N: usize>(root: &Path, args: [&str; N]) -> Command {
    let mut c = Command::new(env!("CARGO"));
    c.current_dir(root).args(args);
    c
}
