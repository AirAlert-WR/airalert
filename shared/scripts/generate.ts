/**
 * Type-sync generator.
 *
 * Single source of truth: the Zod schemas in `shared/src`. This script
 *
 *   1. converts them to a JSON Schema document (sprachneutrales Artefakt),
 *   2. generates Pydantic v2 models for the Python controller from it, and
 *   3. emits a controller-scoped JSON Schema (the flat MQTT wire types) that the
 *      Rust controller compiles into types via typify (in its build.rs).
 *
 * Run with:  deno task gen:types   (from the repo root)
 *
 * Requires `datamodel-codegen` on PATH (pip install datamodel-code-generator)
 * for the Python step; the JSON Schema steps have no external dependency. The
 * Rust step needs no tool here — typify runs at `cargo build` from the emitted
 * controller schema.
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

// Resolve paths relative to the repo root (this file lives in shared/scripts).
const REPO_ROOT = new URL("../../", import.meta.url);
const SCHEMA_OUT = new URL("shared/schema/airalert.schema.json", REPO_ROOT);
const CONTROLLER_SCHEMA_OUT = new URL("shared/schema/airalert.controller.schema.json", REPO_ROOT);
const PY_OUT = new URL("controller/rpi/app/src/generated/models.py", REPO_ROOT);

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
    const doc = relaxForTypify(buildJsonSchema(CONTROLLER_SCHEMAS, "AirAlertControllerModels"));
    const text = JSON.stringify(doc, null, 2) + "\n";
    await Deno.mkdir(new URL(".", CONTROLLER_SCHEMA_OUT), { recursive: true });
    await Deno.writeTextFile(CONTROLLER_SCHEMA_OUT, text);
    console.log(`✓ Controller schema -> ${CONTROLLER_SCHEMA_OUT.pathname}`);
}

/**
 * datamodel-codegen always emits a placeholder root model for a definitions-only
 * document (`class Model(RootModel[Any])`). Strip it and tidy the import.
 */
function stripRootAlias(py: string): string {
    let s = py.replace(/\n\nclass \w+\(RootModel\[Any\]\):\n(?: {4}.*\n)+/, "\n");
    const withoutImport = s.replace(/from pydantic import[^\n]*\n/, "");
    if (!withoutImport.includes("RootModel")) {
        s = s.replace(
            /from pydantic import ([^\n]*)/,
            (_m, names: string) =>
                "from pydantic import " +
                names.split(",").map((x) => x.trim()).filter((x) => x !== "RootModel").join(", "),
        );
    }
    return s;
}

async function writePythonModels(schemaPath: string): Promise<void> {
    await Deno.mkdir(new URL(".", PY_OUT), { recursive: true });
    const cmd = new Deno.Command("datamodel-codegen", {
        args: [
            "--input", schemaPath,
            "--input-file-type", "jsonschema",
            "--output", PY_OUT.pathname,
            "--output-model-type", "pydantic_v2.BaseModel",
            "--use-double-quotes",
            "--disable-timestamp",
            "--use-schema-description",
            "--target-python-version", "3.11",
        ],
        stdout: "inherit",
        stderr: "inherit",
    });
    let code: number;
    try {
        ({ code } = await cmd.output());
    } catch (_e) {
        console.warn(
            "! datamodel-codegen not found on PATH — skipping Python model generation.\n" +
                "  Install it with: pip install datamodel-code-generator",
        );
        return;
    }
    if (code !== 0) throw new Error(`datamodel-codegen exited with code ${code}`);

    // Post-process and (re)write.
    const py = await Deno.readTextFile(PY_OUT);
    await Deno.writeTextFile(PY_OUT, stripRootAlias(py));

    // Ensure the generated dir is an importable package.
    const initPath = new URL("controller/rpi/app/src/generated/__init__.py", REPO_ROOT);
    await Deno.writeTextFile(
        initPath,
        '"""Generated models — do not edit. Run `deno task gen:types`."""\n' +
            "from .models import *  # noqa: F401,F403\n",
    );
    console.log(`✓ Pydantic models -> ${PY_OUT.pathname}`);
}

if (import.meta.main) {
    const schemaPath = await writeJsonSchema();
    await writeControllerJsonSchema();
    await writePythonModels(schemaPath);
}
