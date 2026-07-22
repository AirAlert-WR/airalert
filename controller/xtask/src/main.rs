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
//! `build` also installs the produced binary, named by target + features, into
//! `controller/_output/` (e.g. `airalert-rpi-hw`, `airalert-esp32-tls-hw.elf`).

use std::path::{Path, PathBuf};
use std::process::{exit, Command};

const ESP32_TARGET: &str = "riscv32imc-unknown-none-elf";

fn workspace_root() -> PathBuf {
    // xtask lives at controller/xtask; the workspace root is its parent.
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_path_buf()
}

/// Run a command to completion, replacing this process's exit code with its own.
fn run(cmd: &mut Command) -> ! {
    exit(status(cmd));
}

/// Run a command and return its exit code (without exiting).
fn status(cmd: &mut Command) -> i32 {
    cmd.status()
        .unwrap_or_else(|e| fail(&format!("failed to spawn: {e}")))
        .code()
        .unwrap_or(1)
}

/// Copy a produced artifact into `controller/_output/` under a curated name.
fn install(src: PathBuf, name: &str, root: &Path) {
    let out = root.join("_output");
    if let Err(e) = std::fs::create_dir_all(&out) {
        eprintln!("xtask: cannot create _output/: {e}");
        return;
    }
    match std::fs::copy(&src, out.join(name)) {
        Ok(_) => eprintln!("xtask: installed -> _output/{name}"),
        Err(e) => eprintln!("xtask: install of {} failed: {e}", src.display()),
    }
}

fn profile_dir(args: &[String]) -> &'static str {
    if args.iter().any(|a| a == "--release") {
        "release"
    } else {
        "debug"
    }
}

fn has(args: &[String], flag: &str) -> bool {
    args.iter().any(|a| a == flag)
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
  cargo xtask esp32 build [--release] [--hw] [--tls] [--provision]
  cargo xtask esp32 flash";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let root = workspace_root();
    match (
        args.first().map(String::as_str),
        args.get(1).map(String::as_str),
    ) {
        (Some("rpi"), Some("run")) => {
            let mut c = cargo(&root, ["run", "-p", "airalert-controller-rpi"]);
            c.args(&args[2..]);
            run(&mut c);
        }
        (Some("rpi"), Some("selftest")) => {
            let mut c = cargo(
                &root,
                ["run", "-p", "airalert-controller-rpi", "--", "--selftest"],
            );
            run(&mut c);
        }
        (Some("rpi"), Some("build")) => {
            let mut c = cargo(&root, ["build", "-p", "airalert-controller-rpi"]);
            if has(&args, "--release") {
                c.arg("--release");
            }
            let hw = has(&args, "--hw");
            if hw {
                c.args(["--features", "rpi"]);
            }
            let code = status(&mut c);
            if code == 0 {
                let src = root
                    .join("target")
                    .join(profile_dir(&args))
                    .join("airalert-rpi");
                install(
                    src,
                    if hw {
                        "airalert-rpi-hw"
                    } else {
                        "airalert-rpi"
                    },
                    &root,
                );
            }
            exit(code);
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
            if has(&args, "--release") {
                c.arg("--release");
            }
            let mut feats: Vec<&str> = Vec::new();
            let mut suffix = String::new();
            if has(&args, "--hw") {
                feats.push("esp32-sensors");
                suffix.push_str("-hw");
            }
            if has(&args, "--tls") {
                feats.push("tls");
                suffix.push_str("-tls");
            }
            if has(&args, "--provision") {
                feats.push("provisioning");
                suffix.push_str("-prov");
            }
            if !feats.is_empty() {
                c.args(["--features", &feats.join(",")]);
            }
            let code = status(&mut c);
            if code == 0 {
                let src = root
                    .join("hardware/esp32/app/target")
                    .join(ESP32_TARGET)
                    .join(profile_dir(&args))
                    .join("airalert-esp32");
                install(src, &format!("airalert-esp32{suffix}.elf"), &root);
            }
            exit(code);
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
