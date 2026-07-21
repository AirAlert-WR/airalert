/**
 * Type-sync generator.
 *
 * Single source of truth: the Zod schemas in `shared/src`. This script
 *
 *   1. converts them to a JSON Schema document (sprachneutrales Artefakt), and
 *   2. generates Pydantic v2 models for the Python controller from it.
 *
 * Run with:  deno task gen:types   (from the repo root)
 *
 * Requires `datamodel-codegen` on PATH (pip install datamodel-code-generator)
 * for the Python step; the JSON Schema step has no external dependency.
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

// Resolve paths relative to the repo root (this file lives in shared/scripts).
const REPO_ROOT = new URL("../../", import.meta.url);
const SCHEMA_OUT = new URL("shared/schema/airalert.schema.json", REPO_ROOT);
const PY_OUT = new URL("controller/rpi/app/src/generated/models.py", REPO_ROOT);

/**
 * Build one JSON Schema document holding every contract type under
 * `definitions`. A single wrapper object whose properties are the very schema
 * objects also registered as `definitions` makes each cross-type usage a
 * `$ref` instead of an inlined duplicate.
 */
function buildJsonSchema(): Record<string, unknown> {
    const wrapper = z.object(SCHEMAS);
    const doc = zodToJsonSchema(wrapper, {
        definitions: SCHEMAS,
        $refStrategy: "root",
    }) as { definitions?: Record<string, unknown> };
    return {
        $schema: "http://json-schema.org/draft-07/schema#",
        title: "AirAlertSharedModels",
        definitions: doc.definitions ?? {},
    };
}

async function writeJsonSchema(): Promise<string> {
    const text = JSON.stringify(buildJsonSchema(), null, 2) + "\n";
    await Deno.mkdir(new URL(".", SCHEMA_OUT), { recursive: true });
    await Deno.writeTextFile(SCHEMA_OUT, text);
    console.log(`✓ JSON Schema     -> ${SCHEMA_OUT.pathname}`);
    return SCHEMA_OUT.pathname;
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
    await writePythonModels(schemaPath);
}
