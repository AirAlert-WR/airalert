/**
 * Package-boundary lint (Grundgesetz G1 — import direction outside→inside).
 *
 * Every module folder (`cloud/modules/<name>/`) and every instance
 * (`instances/<name>/`) is a **package**. A package may not reach *outside*
 * itself with a relative import — cross-package coupling goes through injection
 * (deps passed as args/params) or a package specifier (`@airalert/…`), never a
 * `../` path into a sibling. The collection-central files (`cloud/modules/*.ts`:
 * config, descriptor, images, podman) are the outer layer and may import
 * *inward* into modules; that is the allowed direction.
 *
 * The ALLOWLIST is the migration backlog: entries still to be inverted to
 * injection. The phase is done when it is empty. Any relative import that
 * crosses a package boundary and is not allow-listed fails the check; any stale
 * allow-list entry (no longer a real import) fails too, so the list can only
 * shrink honestly.
 *
 * Runs on Deno (`deno run --allow-read cloud/_helpers/check-boundaries.ts`, the
 * CI/hook path) and on Bun (`bun run …`) — it uses only `node:` APIs.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as path from "node:path/posix";

const here = path.dirname(fileURLToPath(import.meta.url)); // cloud/_helpers
const REPO_ROOT = path.resolve(here, "..", "..");
const SCAN_ROOTS = ["cloud/modules", "instances"];

/**
 * Cross-boundary relative imports still to be inverted (source repo-path → the
 * relative specifier). Every entry is a Phase 2.3 to-do; the list must reach
 * empty. Keep it sorted for readable diffs.
 */
const ALLOWLIST: ReadonlySet<string> = new Set([
    "cloud/modules/auth/deploy/aws.ts -> ../../config.ts",
    "cloud/modules/auth/deploy/docker.ts -> ../../config.ts",
    "cloud/modules/auth/module.ts -> ../descriptor.ts",
    "cloud/modules/broker/deploy/aws.ts -> ../../config.ts",
    "cloud/modules/broker/deploy/docker.ts -> ../../config.ts",
    "cloud/modules/broker/module.ts -> ../descriptor.ts",
    "cloud/modules/compute/deploy/aws.ts -> ../../config.ts",
    "cloud/modules/compute/deploy/docker.ts -> ../../config.ts",
    "cloud/modules/compute/module.ts -> ../descriptor.ts",
    "cloud/modules/compute/runtime/api.ts -> ../../auth/runtime/middleware.ts",
    "cloud/modules/compute/runtime/api.ts -> ../../broker/runtime/bootstrap.ts",
    "cloud/modules/compute/runtime/api.ts -> ../../datastore/module.ts",
    "cloud/modules/compute/runtime/aws/api.ts -> ../../../datastore/runtime/postgres.ts",
    "cloud/modules/compute/runtime/aws/ingest.ts -> ../../../broker/runtime/aws/retrigger.ts",
    "cloud/modules/compute/runtime/aws/ingest.ts -> ../../../datastore/runtime/postgres.ts",
    "cloud/modules/compute/runtime/docker/api.ts -> ../../../datastore/runtime/postgres.ts",
    "cloud/modules/compute/runtime/docker/ingest.ts -> ../../../broker/runtime/config.ts",
    "cloud/modules/compute/runtime/docker/ingest.ts -> ../../../broker/runtime/credentials.ts",
    "cloud/modules/compute/runtime/docker/ingest.ts -> ../../../broker/runtime/docker/retrigger.ts",
    "cloud/modules/compute/runtime/docker/ingest.ts -> ../../../datastore/runtime/credential_store.ts",
    "cloud/modules/compute/runtime/docker/ingest.ts -> ../../../datastore/runtime/postgres.ts",
    "cloud/modules/compute/runtime/ingest.ts -> ../../datastore/module.ts",
    "cloud/modules/datastore/deploy/aws.ts -> ../../config.ts",
    "cloud/modules/datastore/deploy/docker.ts -> ../../config.ts",
    "cloud/modules/datastore/module.ts -> ../descriptor.ts",
    "cloud/modules/frontend/deploy/docker.ts -> ../../config.ts",
    "cloud/modules/frontend/module.ts -> ../descriptor.ts",
]);

/** The package a repo-relative file belongs to. */
function packageRootOf(repoPath: string): string {
    const p = repoPath.split("/");
    if (p[0] === "cloud" && p[1] === "modules") {
        // cloud/modules/<name>/…  → a module package; cloud/modules/<file> → central.
        return p.length >= 4 ? `cloud/modules/${p[2]}` : "cloud/modules";
    }
    if (p[0] === "instances") return `instances/${p[1]}`;
    return path.dirname(repoPath);
}

/** A module or instance package — the layers that must not import outward. */
function isLeafPackage(root: string): boolean {
    return /^cloud\/modules\/[^/]+$/.test(root) || /^instances\/[^/]+$/.test(root);
}

/** All relative import specifiers in a source file. */
function relativeImports(source: string): string[] {
    const specs: string[] = [];
    const patterns = [
        /\bfrom\s*["']([^"']+)["']/g, // import … from "x" / export … from "x"
        /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g, // dynamic import("x")
        /^\s*import\s+["']([^"']+)["']/gm, // side-effect import "x"
    ];
    for (const re of patterns) {
        for (const m of source.matchAll(re)) {
            if (m[1].startsWith(".")) specs.push(m[1]);
        }
    }
    return specs;
}

function walk(dir: string, out: string[]): void {
    let entries;
    try {
        entries = readdirSync(dir);
    } catch {
        return; // a scan root may not exist yet
    }
    for (const name of entries) {
        if (name === "node_modules") continue;
        const abs = path.join(dir, name);
        if (statSync(abs).isDirectory()) {
            walk(abs, out);
        } else if (/\.(ts|tsx)$/.test(name)) {
            out.push(abs);
        }
    }
}

const files: string[] = [];
for (const root of SCAN_ROOTS) walk(path.join(REPO_ROOT, root), files);

const violations: string[] = [];
const seen = new Set<string>();
for (const abs of files) {
    const repoPath = path.relative(REPO_ROOT, abs);
    const sourceRoot = packageRootOf(repoPath);
    if (!isLeafPackage(sourceRoot)) continue; // central/outer layer may import inward
    const dir = path.dirname(repoPath);
    for (const spec of relativeImports(readFileSync(abs, "utf8"))) {
        const target = path.normalize(path.join(dir, spec));
        const withinPackage = target === sourceRoot || target.startsWith(sourceRoot + "/");
        if (withinPackage) continue;
        const key = `${repoPath} -> ${spec}`;
        seen.add(key);
        if (!ALLOWLIST.has(key)) violations.push(key);
    }
}

const stale = [...ALLOWLIST].filter((k) => !seen.has(k));

let failed = false;
if (violations.length > 0) {
    failed = true;
    console.error(`boundary lint: ${violations.length} un-allowed cross-package import(s):`);
    for (const v of violations.sort()) console.error(`  ✗ ${v}`);
    console.error("  -> invert to injection or a package specifier, or (temporarily) allow-list it.");
}
if (stale.length > 0) {
    failed = true;
    console.error(`boundary lint: ${stale.length} stale allow-list entr(y/ies) — remove:`);
    for (const s of stale.sort()) console.error(`  - ${s}`);
}
if (failed) {
    (globalThis as { process?: { exit(code: number): never } }).process?.exit(1);
    throw new Error("boundary lint failed");
}
console.log(`boundary lint: ok (${files.length} files, ${ALLOWLIST.size} allow-listed to invert)`);
