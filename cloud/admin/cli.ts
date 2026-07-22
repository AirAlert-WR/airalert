/**
 * AirAlert Admin CLI — portable instances (backup / restore / export / import).
 *
 * A platform-agnostic rescue tool that works directly over the {@link AdminStore}
 * ports, independent of the web frontend. The datastore is PostgreSQL everywhere
 * (a docker container or Amazon RDS), so there is one adapter; it reads/writes a
 * single portable JSON snapshot, so an instance's state survives re-deploys and
 * can move between instances.
 *
 *   deno task admin export backup.json
 *   deno task admin import backup.json --clear
 *
 * The adapter connects via DATABASE_URL — set it to the target instance (the
 * same env var the services use).
 */
import { InstanceBackupSchema, parseWithSchema } from "@airalert/shared";
import { type AdminStore, exportInstance, importInstance } from "@airalert/core";

const USAGE = `AirAlert Admin CLI — portable instances

Usage:
  admin export <file.json>
  admin import <file.json> [--clear]

Options:
  --clear  (import) Wipe all existing state first, for an exact replica.
           Without it, the snapshot is merged onto the current state.

The datastore is PostgreSQL on every platform; point it with DATABASE_URL
(a local container, or Amazon RDS for the cloud instance).`;

/** Minimal flag parser: splits positionals from boolean --flags. */
function parseArgv(argv: string[]): { positional: string[]; flags: Set<string> } {
    const positional: string[] = [];
    const flags = new Set<string>();
    for (const arg of argv) {
        if (arg.startsWith("--")) flags.add(arg.slice(2));
        else positional.push(arg);
    }
    return { positional, flags };
}

/** The single PostgreSQL adapter (docker container or RDS, chosen by DATABASE_URL). */
async function loadStore(): Promise<AdminStore> {
    const { PostgresDatastore } = await import("../modules/datastore/runtime/postgres.ts");
    return new PostgresDatastore();
}

async function closeStore(store: AdminStore): Promise<void> {
    const maybe = store as { close?: () => Promise<void> };
    if (typeof maybe.close === "function") await maybe.close();
}

function fail(message: string): never {
    console.error(`error: ${message}\n\n${USAGE}`);
    Deno.exit(1);
}

async function main(): Promise<void> {
    const { positional, flags } = parseArgv(Deno.args);
    const [command, file] = positional;

    if (!command || command === "help" || flags.has("help")) {
        console.log(USAGE);
        return;
    }
    if (command !== "export" && command !== "import") fail(`unknown command "${command}"`);
    if (!file) fail(`${command} requires a <file.json> path`);

    const store = await loadStore();
    try {
        await store.init();

        if (command === "export") {
            const backup = await exportInstance(store, new Date().toISOString());
            await Deno.writeTextFile(file, JSON.stringify(backup, null, 2));
            console.log(
                `Exported ${backup.devices.length} device(s), ${backup.slots.length} slot(s), ` +
                    `${backup.measurements.length} measurement(s) -> ${file}`,
            );
        } else {
            const raw = JSON.parse(await Deno.readTextFile(file));
            const backup = parseWithSchema(raw, InstanceBackupSchema);
            const clear = flags.has("clear");
            const counts = await importInstance(store, backup, { clear });
            console.log(
                `Imported ${counts.devices} device(s), ${counts.slots} slot(s), ` +
                    `${counts.measurements} measurement(s)` +
                    (clear ? " (cleared first)" : " (merged)"),
            );
        }
    } finally {
        await closeStore(store);
    }
}

await main();
