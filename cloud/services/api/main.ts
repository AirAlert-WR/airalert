import { Hono } from "hono";
import { cors } from "hono/cors";
import {
    AppError,
    MutableControllerCloudSettingsSchema,
    parseWithSchema,
    ValidationError,
} from "@airalert/shared";

import { serverConfig } from "../common/config.ts";
import { ensureSchema } from "../common/db.ts";
import { ensureBucket } from "../common/storage.ts";
import { requireAuth } from "./src/auth.ts";
import {
    addController,
    delController,
    getAllControllers,
    getController,
    modController,
} from "./src/controllers.ts";
import { getDataForTime, getDataGuiding } from "./src/data.ts";

const app = new Hono();

app.use("*", cors());

/** Translate thrown {@link AppError}s into JSON responses. */
app.onError((err, c) => {
    const e = err instanceof AppError ? err : new AppError("Unexpected error occurred");
    if (!(err instanceof AppError)) console.error("Unhandled error:", err);
    return c.json({ message: e.message }, e.statusCode as 400);
});

app.get("/health", (c) => c.json({ status: "ok" }));

// ---- Controllers ---------------------------------------------------------
const controllers = new Hono();
controllers.use("*", requireAuth);

controllers.get("/", async (c) => c.json(await getAllControllers()));

controllers.post("/", async (c) => {
    const settings = parseWithSchema(await c.req.json().catch(() => ({})), MutableControllerCloudSettingsSchema);
    const id = await addController(settings);
    return c.json({ message: "Successfully added new controller", id }, 201);
});

controllers.get("/:id", async (c) => c.json(await getController(c.req.param("id"))));

controllers.put("/:id", async (c) => {
    const settings = parseWithSchema(await c.req.json().catch(() => ({})), MutableControllerCloudSettingsSchema);
    await modController(c.req.param("id"), settings);
    return c.json({ message: `Successfully updated controller ${c.req.param("id")}` });
});

controllers.delete("/:id", async (c) => {
    await delController(c.req.param("id"));
    return c.json({ message: `Successfully deleted controller ${c.req.param("id")}` });
});

app.route("/controllers", controllers);

// ---- Data ----------------------------------------------------------------
const data = new Hono();
data.use("*", requireAuth);

data.get("/guiding", (c) => c.json(getDataGuiding()));

data.get("/forTime", async (c) => {
    const untilTimeStamp = c.req.query("untilTimeStamp");
    const segments = c.req.query("segments");
    if (!untilTimeStamp || !segments) {
        throw new ValidationError("Query parameters 'untilTimeStamp' and 'segments' are required");
    }
    return c.json(await getDataForTime(untilTimeStamp, Number.parseInt(segments, 10)));
});

app.route("/data", data);

// ---- Boot ----------------------------------------------------------------
await ensureSchema();
await ensureBucket();
console.log(`AirAlert API listening on :${serverConfig.port}`);
Deno.serve({ port: serverConfig.port }, app.fetch);
