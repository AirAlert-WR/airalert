import {
    controllerIdFromTopic,
    DataAirQualitySchema,
    SENSOR_TOPIC_FILTER,
    TASK_NAME_SENSOR,
    taskTopic,
} from "@airalert/shared";

import { ensureSchema, sql } from "../common/db.ts";
import { connectMqtt } from "../common/mqtt.ts";
import { ensureServiceAccount } from "../common/service_account.ts";

/**
 * MQTT ingest worker.
 *
 * Subscribes to `+/sensor`, stores every measurement from an authorized
 * controller, then — after that controller's configured interval — re-triggers
 * a measurement by publishing to `<id>/task`. This replaces the former AWS IoT
 * rule (`SELECT ... FROM '+/sensor'`) plus the `HandleMeasurementLambda`.
 */

const LenientMeasurementSchema = DataAirQualitySchema.partial();

/** Per-controller pending re-trigger timers (avoid stacking). */
const timers = new Map<string, ReturnType<typeof setTimeout>>();

async function isAuthorized(controllerId: string): Promise<boolean> {
    const rows = await sql`SELECT 1 FROM controllers WHERE id = ${controllerId}`;
    return rows.length > 0;
}

async function storeMeasurement(controllerId: string, m: Record<string, number | undefined>) {
    await sql`
        INSERT INTO measurements (controller_id, pm2_5, pm10, co2, temperature, humidity)
        VALUES (
            ${controllerId},
            ${m.pm2_5 ?? null}, ${m.pm10 ?? null}, ${m.co2 ?? null},
            ${m.temperature ?? null}, ${m.humidity ?? null}
        )
    `;
}

async function intervalFor(controllerId: string): Promise<number> {
    const rows = await sql<{ interval: number }[]>`
        SELECT interval FROM controllers WHERE id = ${controllerId}
    `;
    return rows[0]?.interval ?? 30;
}

async function main() {
    await ensureSchema();
    await ensureServiceAccount();
    const client = await connectMqtt("airalert-ingest");
    console.log(`AirAlert ingest connected; subscribing to '${SENSOR_TOPIC_FILTER}'`);
    await client.subscribeAsync(SENSOR_TOPIC_FILTER);

    client.on("message", async (topic, payload) => {
        try {
            const controllerId = controllerIdFromTopic(topic);
            if (!controllerId) return;

            if (!(await isAuthorized(controllerId))) {
                console.warn(`Controller '${controllerId}' not registered — ignoring.`);
                return;
            }

            const parsed = LenientMeasurementSchema.safeParse(JSON.parse(payload.toString("utf-8")));
            if (!parsed.success) {
                console.warn(`Bad measurement from '${controllerId}':`, parsed.error.message);
                return;
            }
            await storeMeasurement(controllerId, parsed.data);

            // Schedule the next measurement trigger after the configured interval.
            const interval = await intervalFor(controllerId);
            const existing = timers.get(controllerId);
            if (existing !== undefined) clearTimeout(existing);
            const handle = setTimeout(() => {
                timers.delete(controllerId);
                client.publish(
                    taskTopic(controllerId),
                    JSON.stringify({ name: TASK_NAME_SENSOR }),
                    { qos: 0 },
                );
            }, interval * 1000);
            timers.set(controllerId, handle);
        } catch (e) {
            console.error("Ingest message error:", e);
        }
    });
}

await main();
