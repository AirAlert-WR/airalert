import postgres from "postgres";
import { dbConfig } from "./config.ts";

/**
 * Shared PostgreSQL client (connection pool). `postgres.js` is a tagged-template
 * client that is safe against injection by default.
 */
export const sql = postgres(dbConfig.url, {
    onnotice: () => {}, // silence NOTICE spam
});

/**
 * Ensure the schema exists. Idempotent — runs the committed `schema.sql`
 * (all statements are `IF NOT EXISTS`) on service start.
 */
export async function ensureSchema(): Promise<void> {
    const schemaUrl = new URL("../db/schema.sql", import.meta.url);
    const ddl = await Deno.readTextFile(schemaUrl);
    await sql.unsafe(ddl);
}
