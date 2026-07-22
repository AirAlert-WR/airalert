/**
 * Type-sync generator.
 *
 * Single source of truth: the Zod schemas in `shared/src`. This script
 *
 *   1. converts them to a JSON Schema document (language-neutral reference), and
 *   2. emits a controller-scoped JSON Schema (the flat MQTT wire types) that the
 *      Rust controller compiles into no_std types via typify (controller/core/
 *      build.rs).
 *
 * Run with:  deno task gen:types   (from the repo root)
 *
 * No external tool is needed — the JSON Schema steps are pure, and the Rust
 * models are generated at `cargo build` from the emitted controller schema.
 */
import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ZodTypeAny } from "zod";

import {
    DataAirQualityForControllerSchema,
    DataAirQualityForTimeSchema,
    DataAirQualitySchema,
    DataAirQualityStoredEntrySchema,
} from "../src/data.ts";
import {
    ControllerCloudSettingsSchema,
    ControllerConfigSchema,
    MutableControllerCloudSettingsSchema,
} from "../src/controller.ts";
import { DesiredControllerStateSchema, TaskCommandSchema } from "../src/mqtt.ts";
import { DeviceAnnounceSchema, DeviceSchema } from "../src/device.ts";
import { MutableSlotSettingsSchema, SlotSchema } from "../src/slot.ts";

/** Every schema that becomes part of the cross-language contract. */
const SCHEMAS: Record<string, ZodTypeAny> = {
    DataAirQuality: DataAirQualitySchema,
    DataAirQualityStoredEntry: DataAirQualityStoredEntrySchema,
    DataAirQualityForController: DataAirQualityForControllerSchema,
    DataAirQualityForTime: DataAirQualityForTimeSchema,
    MutableControllerCloudSettings: MutableControllerCloudSettingsSchema,
    ControllerCloudSettings: ControllerCloudSettingsSchema,
    ControllerConfig: ControllerConfigSchema,
    TaskCommand: TaskCommandSchema,
    DesiredControllerState: DesiredControllerStateSchema,
    DeviceAnnounce: DeviceAnnounceSchema,
    Device: DeviceSchema,
    MutableSlotSettings: MutableSlotSettingsSchema,
    Slot: SlotSchema,
};

/**
 * Controller-scoped contract: the flat MQTT wire types a controller actually
 * exchanges (it never touches cloud-only types like Slot/Device). Kept flat so
 * typify (Rust) needs no nested-$ref resolution — see writeControllerJsonSchema.
 */
const CONTROLLER_SCHEMAS: Record<string, ZodTypeAny> = {
    DataAirQuality: DataAirQualitySchema,
    DeviceAnnounce: DeviceAnnounceSchema,
    TaskCommand: TaskCommandSchema,
};

// Resolve paths relative to the repo root (this file lives in shared/_helpers).
const REPO_ROOT = new URL("../../", import.meta.url);
const SCHEMA_OUT = new URL("shared/schema/airalert.schema.json", REPO_ROOT);
const CONTROLLER_SCHEMA_OUT = new URL("shared/schema/airalert.controller.schema.json", REPO_ROOT);

/**
 * Build one JSON Schema document holding every contract type under
 * `definitions`. A single wrapper object whose properties are the very schema
 * objects also registered as `definitions` makes each cross-type usage a
 * `$ref` instead of an inlined duplicate.
 */
function buildJsonSchema(
    schemas: Record<string, ZodTypeAny> = SCHEMAS,
    title = "AirAlertSharedModels",
): Record<string, unknown> {
    const wrapper = z.object(schemas);
    const doc = zodToJsonSchema(wrapper, {
        definitions: schemas,
        $refStrategy: "root",
    }) as { definitions?: Record<string, unknown> };
    return {
        $schema: "http://json-schema.org/draft-07/schema#",
        title,
        definitions: doc.definitions ?? {},
    };
}

/**
 * Recursively drop validation-only keywords typify would turn into wrapper
 * newtypes (e.g. a `minLength` string becomes a `String`-newtype with TryFrom).
 * The controller wire types need no such validation — the cloud validates.
 */
function relaxForTypify(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(relaxForTypify);
    if (value && typeof value === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            if (k === "minLength" || k === "maxLength" || k === "minimum" || k === "exclusiveMinimum") continue;
            out[k] = relaxForTypify(v);
        }
        return out;
    }
    return value;
}

async function writeJsonSchema(): Promise<string> {
    const text = JSON.stringify(buildJsonSchema(), null, 2) + "\n";
    await Deno.mkdir(new URL(".", SCHEMA_OUT), { recursive: true });
    await Deno.writeTextFile(SCHEMA_OUT, text);
    console.log(`✓ JSON Schema     -> ${SCHEMA_OUT.pathname}`);
    return SCHEMA_OUT.pathname;
}

/** Emit the flat, typify-friendly controller schema consumed by the Rust build. */
async function writeControllerJsonSchema(): Promise<void> {
    const doc = relaxForTypify(
        buildJsonSchema(CONTROLLER_SCHEMAS, "AirAlertControllerModels"),
    ) as { definitions: Record<string, { properties?: Record<string, unknown> }> };
    // The controller dispatches tasks by name only; drop TaskCommand.data so the
    // generated types stay no_std-clean (no serde_json::Map in the shared core).
    const task = doc.definitions?.TaskCommand;
    if (task?.properties) delete task.properties.data;

    const text = JSON.stringify(doc, null, 2) + "\n";
    await Deno.mkdir(new URL(".", CONTROLLER_SCHEMA_OUT), { recursive: true });
    await Deno.writeTextFile(CONTROLLER_SCHEMA_OUT, text);
    console.log(`✓ Controller schema -> ${CONTROLLER_SCHEMA_OUT.pathname}`);
}

if (import.meta.main) {
    await writeJsonSchema();
    await writeControllerJsonSchema();
    // The controller is Rust: it generates its own no_std models from the
    // controller schema at `cargo build` (controller/core/build.rs) — no
    // language-specific generation step here.
}
