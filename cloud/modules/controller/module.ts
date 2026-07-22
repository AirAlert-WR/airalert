/**
 * controller module — neutral contract.
 *
 * The device firmware. Unlike the cloud modules it has **no Pulumi deploy**:
 * build ≠ deploy. Firmware is built out-of-band — the Nix devshell provides the
 * toolchain, `xtask` cross-compiles each target, and the git hooks refresh the
 * artifacts — and installed under `controller/output/`. `pulumi up` never builds
 * it. A device's *runtime* bootstrap (the `config.toml` telling it how to reach
 * the broker) is served by the compute api (see the broker module).
 *
 * This file is the contract only: the hardware **target registry** (names are
 * data, from shared) and the artifact-output convention. The Rust workspace
 * stays at `controller/` — its build tree — and is not relocated under modules/.
 */
import { CONTROLLER_TARGETS, type ControllerTarget } from "@airalert/shared/targets.ts";

/**
 * Base artifact each target installs into `controller/output/`. Feature variants
 * compose suffixes onto the base — rpi: `-hw`; esp32: `-tls` / `-hw` / `-prov`
 * (e.g. `airalert-esp32-tls-hw.elf`). The extension is target-specific.
 */
export const ARTIFACTS: Record<ControllerTarget, { base: string; ext: string }> = {
    rpi: { base: "airalert-rpi", ext: "" },
    esp32: { base: "airalert-esp32", ext: ".elf" },
};

export const descriptor = {
    name: "controller",
    /** Hardware targets the controller workspace builds (from shared). */
    targets: CONTROLLER_TARGETS,
    /** The Cargo workspace (build tree) — not relocated under modules/. */
    workspace: "controller",
    /** Where xtask installs curated artifacts (git-ignored). */
    output: "controller/output",
    /** No "deploy": firmware is built out-of-band, never during `pulumi up`. */
    provides: ["build", "runtime"] as const,
};
