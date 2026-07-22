/**
 * AirAlert Admin CLI — portable instances (backup / restore / export / import).
 *
 * A platform-agnostic rescue tool that works directly over the {@link AdminStore}
 * ports, independent of the web frontend. It selects the datastore adapter by
 * platform (docker/Postgres or aws/DynamoDB) and reads/writes a single portable
 * JSON snapshot, so an instance's state survives re-deploys and can even move
 * between platforms.
 *
 *   deno task admin export backup.json
 *   deno task admin import backup.json --clear
 *   deno task admin import backup.json --platform aws
 *
 * The platform defaults to $AIRALERT_PLATFORM (or "docker"); the adapter reads
 * its connection settings from the same env vars the services use.
 */
import { InstanceBackupSchema, parseWithSchema } from "@airalert/shared";
import { type AdminStore, exportInstance, importInstance } from "@airalert/core";

type PlatformName = "docker" | "aws";

const USAGE = `AirAlert Admin CLI — portable instances

Usage:
  admin export <file.json> [--platform docker|aws]
  admin import <file.json> [--clear] [--platform docker|aws]

Options:
  --platform  Target platform / adapter (default: $AIRALERT_PLATFORM or "docker").
  --clear     (import) Wipe all existing state first, for an exact replica.
              Without it, the snapshot is merged onto the current state.`;

/** Minimal flag parser: splits positionals from --flags and --key value pairs. */
function parseArgv(argv: string[]): { positional: string[]; flags: Map<string, string | true> } {
    const positional: string[] = [];
    const flags = new Map<string, string | true>();
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--platform") {
            flags.set("platform", argv[++i] ?? "");
        } else if (arg.startsWith("--")) {
            flags.set(arg.slice(2), true);
        } else {
            positional.push(arg);
        }
    }
    return { positional, flags };
}

/** Lazily load the adapter for a platform (only its env/deps are touched). */
async function loadStore(platform: PlatformName): Promise<AdminStore> {
    if (platform === "aws") {
        const { DynamoDatastore } = await import("../modules/datastore/runtime/dynamo.ts");
        return new DynamoDatastore();
    }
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

    const platform = (flags.get("platform") ?? Deno.env.get("AIRALERT_PLATFORM") ?? "docker") as PlatformName;
    if (platform !== "docker" && platform !== "aws") fail(`unsupported platform "${platform}"`);

    const store = await loadStore(platform);
    try {
        await store.init();

        if (command === "export") {
            const backup = await exportInstance(store, new Date().toISOString());
            await Deno.writeTextFile(file, JSON.stringify(backup, null, 2));
            console.log(
                `Exported ${backup.devices.length} device(s), ${backup.slots.length} slot(s), ` +
                    `${backup.measurements.length} measurement(s) -> ${file} (${platform})`,
            );
        } else {
            const raw = JSON.parse(await Deno.readTextFile(file));
            const backup = parseWithSchema(raw, InstanceBackupSchema);
            const clear = flags.get("clear") === true;
            const counts = await importInstance(store, backup, { clear });
            console.log(
                `Imported ${counts.devices} device(s), ${counts.slots} slot(s), ` +
                    `${counts.measurements} measurement(s) into ${platform}` +
                    (clear ? " (cleared first)" : " (merged)"),
            );
        }
    } finally {
        await closeStore(store);
    }
}

await main();
