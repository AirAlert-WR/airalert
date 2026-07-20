import type { ZodType } from "zod";
import { ValidationError } from "./errors.ts";

/**
 * Parse a JSON string against a Zod schema, raising a {@link ValidationError}
 * (HTTP 400) on any parse or validation failure.
 */
export function parseJsonWithSchema<T>(json: string, schema: ZodType<T>): T {
    try {
        return schema.parse(JSON.parse(json));
    } catch (e) {
        throw new ValidationError(`Could not parse against schema: ${e}`);
    }
}

/**
 * Validate an already-parsed value against a Zod schema, raising a
 * {@link ValidationError} (HTTP 400) on failure.
 */
export function parseWithSchema<T>(value: unknown, schema: ZodType<T>): T {
    try {
        return schema.parse(value);
    } catch (e) {
        throw new ValidationError(`Could not parse against schema: ${e}`);
    }
}
