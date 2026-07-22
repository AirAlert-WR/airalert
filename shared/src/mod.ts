/**
 * @airalert/shared — the single source of truth for domain types shared
 * between the cloud (TypeScript) and the controller (Python, via generated
 * models). Zod schemas here are exported as JSON Schema and Pydantic models
 * by `scripts/generate.ts`.
 */
export * from "./data.ts";
export * from "./controller.ts";
export * from "./device.ts";
export * from "./slot.ts";
export * from "./backup.ts";
export * from "./targets.ts";
export * from "./mqtt.ts";
export * from "./errors.ts";
export * from "./validate.ts";
