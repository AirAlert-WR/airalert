import { Hono } from "hono";
import { cors } from "hono/cors";
import {
    AppError,
    MutableControllerCloudSettingsSchema,
    parseWithSchema,
    ValidationError,
} from "@airalert/shared";
import {
    addController,
    delController,
    getAllControllers,
    getController,
    getDataForTime,
    getDataGuiding,
    modController,
    type Services,
} from "@airalert/core";

import { serverConfig } from "./config.ts";
import { PostgresDatastore } from "./adapters/postgres.ts";
import { MinioObjectStore } from "./adapters/minio.ts";
import { DockerDeviceProvisioner } from "./adapters/provisioner.ts";
import { requireAuth } from "./auth.ts";

/** Wire the docker adapters to the shared handlers. */
const datastore = new PostgresDatastore();
const svc: Services = {
    datastore,
    objectStore: new MinioObjectStore(),
    provisioner: new DockerDeviceProvisioner(datastore),
};

const app = new Hono();
app.use("*", cors());

app.onError((err, c) => {
    const e = err instanceof AppError ? err : new AppError("Unexpected error occurred");
    if (!(err instanceof AppError)) console.error("Unhandled error:", err);
    return c.json({ message: e.message }, e.statusCode as 400);
});

app.get("/health", (c) => c.json({ status: "ok" }));

// ---- Controllers ----
const controllers = new Hono();
controllers.use("*", requireAuth);
controllers.get("/", async (c) => c.json(await getAllControllers(svc)));
controllers.post("/", async (c) => {
    const settings = parseWithSchema(
        await c.req.json().catch(() => ({})),
        MutableControllerCloudSettingsSchema,
    );
    const id = await addController(svc, settings, Date.now());
    return c.json({ message: "Successfully added new controller", id }, 201);
});
controllers.get("/:id", async (c) => c.json(await getController(svc, c.req.param("id"))));
controllers.put("/:id", async (c) => {
    const settings = parseWithSchema(
        await c.req.json().catch(() => ({})),
        MutableControllerCloudSettingsSchema,
    );
    await modController(svc, c.req.param("id"), settings);
    return c.json({ message: `Successfully updated controller ${c.req.param("id")}` });
});
controllers.delete("/:id", async (c) => {
    await delController(svc, c.req.param("id"));
    return c.json({ message: `Successfully deleted controller ${c.req.param("id")}` });
});
app.route("/controllers", controllers);

// ---- Data ----
const data = new Hono();
data.use("*", requireAuth);
data.get("/guiding", (c) => c.json(getDataGuiding()));
data.get("/forTime", async (c) => {
    const untilTimeStamp = c.req.query("untilTimeStamp");
    const segments = c.req.query("segments");
    if (!untilTimeStamp || !segments) {
        throw new ValidationError("Query parameters 'untilTimeStamp' and 'segments' are required");
    }
    const result = await getDataForTime(
        svc,
        untilTimeStamp,
        Number.parseInt(segments, 10),
        new Date().toISOString(),
    );
    return c.json(result);
});
app.route("/data", data);

// ---- Boot ----
await svc.datastore.init();
await svc.objectStore.ensureReady();
console.log(`AirAlert API (docker) listening on :${serverConfig.port}`);
Deno.serve({ port: serverConfig.port }, app.fetch);
