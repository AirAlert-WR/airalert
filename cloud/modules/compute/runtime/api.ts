/**
 * The AirAlert HTTP api — defined **once** as a Hono app, shared by both
 * platforms. docker serves it with `Deno.serve(app.fetch)`; aws serves the same
 * app as a Lambda via `hono/aws-lambda`. The routes only ever delegate to the
 * shared @airalert/core handlers; the datastore is injected, so the same app
 * runs over the docker container or Amazon RDS unchanged.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { MiddlewareHandler } from "hono";
import {
    AppError,
    MutableSlotSettingsSchema,
    parseWithSchema,
    ValidationError,
} from "@airalert/shared";
import {
    assignDevice,
    createSlot,
    deleteSlot,
    getDataForTime,
    getDataGuiding,
    getSlot,
    listDevices,
    listSlots,
    updateSlot,
} from "@airalert/core";
import type { Datastore } from "@airalert/modules/datastore/module.ts";

/**
 * The cross-module capabilities the api needs but does not own — the auth
 * middleware (from the auth module) and the device bootstrap builder (from the
 * broker module). They are **injected** by the runtime composition root, so this
 * neutral app imports no sibling module (Grundgesetz G1).
 */
export interface ApiCapabilities {
    requireAuth: MiddlewareHandler;
    requireAuthOrBootstrapToken: MiddlewareHandler;
    buildBootstrapToml: () => string;
}

export interface ApiOptions {
    /**
     * Enforce OIDC auth in the app (docker). On aws the API Gateway Cognito
     * authorizer already gates every route, so pass `false` to skip the
     * app-level middleware and avoid validating twice.
     */
    auth?: boolean;
}

/** Build the api over a given datastore + injected capabilities. Pure wiring — no transport, no boot. */
export function createApi(datastore: Datastore, caps: ApiCapabilities, opts: ApiOptions = {}): Hono {
    const auth = opts.auth ?? true;
    const app = new Hono();
    app.use("*", cors());

    app.onError((err, c) => {
        const e = err instanceof AppError ? err : new AppError("Unexpected error occurred");
        if (!(err instanceof AppError)) console.error("Unhandled error:", err);
        return c.json({ message: e.message }, e.statusCode as 400);
    });

    app.get("/health", (c) => c.json({ status: "ok" }));

    // ---- Devices (physical, self-registered) ----
    const devices = new Hono();
    if (auth) devices.use("*", caps.requireAuth);
    devices.get("/", async (c) => c.json(await listDevices(datastore)));
    app.route("/devices", devices);

    // ---- Slots (logical configuration) ----
    const slots = new Hono();
    if (auth) slots.use("*", caps.requireAuth);
    slots.get("/", async (c) => c.json(await listSlots(datastore)));
    slots.post("/", async (c) => {
        const settings = parseWithSchema(await c.req.json().catch(() => ({})), MutableSlotSettingsSchema);
        const id = await createSlot(datastore, settings, Date.now());
        return c.json({ message: "Slot created", id }, 201);
    });
    slots.get("/:id", async (c) => c.json(await getSlot(datastore, c.req.param("id"))));
    slots.put("/:id", async (c) => {
        const settings = parseWithSchema(await c.req.json().catch(() => ({})), MutableSlotSettingsSchema);
        await updateSlot(datastore, c.req.param("id"), settings);
        return c.json({ message: `Slot ${c.req.param("id")} updated` });
    });
    slots.delete("/:id", async (c) => {
        await deleteSlot(datastore, c.req.param("id"));
        return c.json({ message: `Slot ${c.req.param("id")} deleted` });
    });
    slots.post("/:id/assign", async (c) => {
        const body = await c.req.json().catch(() => ({})) as { deviceId?: string | null };
        const deviceId = body.deviceId ?? null;
        await assignDevice(datastore, c.req.param("id"), deviceId);
        return c.json({ message: deviceId ? `Assigned ${deviceId}` : "Cleared assignment" });
    });
    app.route("/slots", slots);

    // ---- Data ----
    const data = new Hono();
    if (auth) data.use("*", caps.requireAuth);
    data.get("/guiding", (c) => c.json(getDataGuiding()));
    data.get("/forTime", async (c) => {
        const untilTimeStamp = c.req.query("untilTimeStamp");
        const segments = c.req.query("segments");
        if (!untilTimeStamp || !segments) {
            throw new ValidationError("Query parameters 'untilTimeStamp' and 'segments' are required");
        }
        return c.json(
            await getDataForTime(datastore, untilTimeStamp, Number.parseInt(segments, 10), new Date().toISOString()),
        );
    });
    app.route("/data", data);

    // ---- Device broker bootstrap (the shared config every device fetches) ----
    // Device-facing: gated by the shared bootstrap token OR operator OIDC, so both
    // a controller's first-boot fetch and the frontend download hit the same route.
    const config = new Hono();
    if (auth) config.use("*", caps.requireAuthOrBootstrapToken);
    config.get("/bootstrap", (c) => {
        c.header("Content-Type", "application/toml");
        c.header("Content-Disposition", 'attachment; filename="config.toml"');
        return c.body(caps.buildBootstrapToml());
    });
    app.route("/config", config);

    return app;
}
