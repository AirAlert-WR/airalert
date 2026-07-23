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
//!       # --hw = real sensors, --tls = TLS broker, --provision = SoftAP setup portal
//!   cargo xtask esp32 provision --ssid <s> --broker <host[:port]>
//!       # write the device's NVS runtime config (Wi-Fi + broker) — one image, many devices
//!   cargo xtask esp32 flash               # flash via espflash (needs the tool + a board)
//!
//! `build` also installs the produced binary, named by target + features, into
//! `controller/_output/` (e.g. `airalert-rpi-hw`, `airalert-esp32-tls-hw.elf`).

use std::path::{Path, PathBuf};
use std::process::{exit, Command};

const ESP32_TARGET: &str = "riscv32imc-unknown-none-elf";
/// Flash offset of the NVS config blob (must match the firmware's read offset).
const NVS_OFFSET: u32 = 0x9000;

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

/// Value of a `--flag value` option, if present.
fn val<'a>(args: &'a [String], flag: &str) -> Option<&'a str> {
    args.iter()
        .position(|a| a == flag)
        .and_then(|i| args.get(i + 1))
        .map(String::as_str)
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
  cargo xtask esp32 provision --ssid <s> --broker <host[:port]> [--psk <p>] \\
                              [--mqtt-user <u>] [--mqtt-pass <p>] [--out <file>] [--verify]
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
        (Some("esp32"), Some("provision")) => {
            provision(&args, &root);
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

/// Build the ESP32 NVS config blob and write it to a file, so the *same*
/// firmware can be pointed at any Wi-Fi/broker by re-flashing just this region.
///
/// The blob is produced by the shared core wire format the firmware reads back —
/// there is no second implementation to drift. Flash it with the printed command
/// (needs `espflash` + a board); no hardware is touched here.
fn provision(args: &[String], root: &Path) -> ! {
    use airalert_controller_core::device_config::{decode, encode, DeviceConfigParams};

    let ssid = val(args, "--ssid").unwrap_or_else(|| fail("provision: --ssid is required"));
    let broker = val(args, "--broker").unwrap_or_else(|| fail("provision: --broker is required"));
    // Broker is "host" or "host:port"; default port 1883 (plaintext) matches the firmware.
    let (broker_host, broker_port) = match broker.rsplit_once(':') {
        Some((h, p)) => (
            h,
            p.parse::<u16>()
                .unwrap_or_else(|_| fail("provision: bad --broker port")),
        ),
        None => (broker, 1883u16),
    };
    // Non-secret dev defaults mirror the shared device registration credential.
    let psk = val(args, "--psk").unwrap_or("airalert");
    let mqtt_username = val(args, "--mqtt-user").unwrap_or("airalert-device");
    let mqtt_password = val(args, "--mqtt-pass").unwrap_or("airalert-device-secret");

    let blob = encode(&DeviceConfigParams {
        ssid,
        psk,
        broker_host,
        broker_port,
        mqtt_username,
        mqtt_password,
    })
    .unwrap_or_else(|| {
        fail("provision: config field empty or too long (see device_config bounds)")
    });

    let out = val(args, "--out")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("_output/esp32-nvs.bin"));
    if let Some(dir) = out.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Err(e) = std::fs::write(&out, &blob) {
        fail(&format!("provision: cannot write {}: {e}", out.display()));
    }

    eprintln!(
        "xtask: wrote NVS config ({} bytes) -> {}",
        blob.len(),
        out.display()
    );
    eprintln!("xtask: ssid={ssid} broker={broker_host}:{broker_port} mqtt-user={mqtt_username}");
    eprintln!(
        "xtask: flash it with:\n  espflash write-bin 0x{NVS_OFFSET:04x} {}",
        out.display()
    );

    if has(args, "--verify") {
        match decode(&blob) {
            Some(c) => eprintln!(
                "xtask: verify OK — ssid={} broker={}:{} mqtt-user={}",
                c.ssid, c.broker_host, c.broker_port, c.mqtt_username
            ),
            None => fail("provision: verify failed (blob did not decode)"),
        }
    }
    exit(0);
}

fn cargo<const N: usize>(root: &Path, args: [&str; N]) -> Command {
    let mut c = Command::new(env!("CARGO"));
    c.current_dir(root).args(args);
    c
}
