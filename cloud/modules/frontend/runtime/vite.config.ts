import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath } from "node:url";

export default defineConfig({
    plugins: [solid()],
    resolve: {
        alias: {
            // Reuse the monorepo's single source of truth for domain types.
            "@airalert/shared": fileURLToPath(new URL("../../../../shared/src/mod.ts", import.meta.url)),
        },
    },
    server: { port: 5173 },
});
