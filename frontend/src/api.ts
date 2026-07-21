import { z } from "zod";
import {
    type ControllerCloudSettings,
    ControllerCloudSettingsSchema,
    type DataAirQuality,
    type DataAirQualityForTime,
    DataAirQualityForTimeSchema,
    DataAirQualitySchema,
    type MutableControllerCloudSettings,
    MutableControllerCloudSettingsSchema,
} from "@airalert/shared";
import { config } from "./config.ts";
import { auth } from "./auth.ts";

async function request(path: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    headers.set("content-type", "application/json");
    if (auth.token) headers.set("Authorization", `Bearer ${auth.token}`);

    const res = await fetch(`${config.apiUrl}${path}`, { ...init, headers });
    if (!res.ok) {
        let message = res.statusText;
        try {
            message = (await res.json()).message ?? message;
        } catch { /* keep statusText */ }
        throw new Error(message);
    }
    return res;
}

/** Typed REST client. Responses are validated with the shared Zod schemas. */
export const api = {
    async listControllers(): Promise<string[]> {
        return z.array(z.string()).parse(await (await request("/controllers")).json());
    },
    async getController(id: string): Promise<ControllerCloudSettings> {
        const res = await request(`/controllers/${encodeURIComponent(id)}`);
        return ControllerCloudSettingsSchema.parse(await res.json());
    },
    async addController(settings: MutableControllerCloudSettings): Promise<{ id: string }> {
        const body = JSON.stringify(MutableControllerCloudSettingsSchema.parse(settings));
        return await (await request("/controllers", { method: "POST", body })).json();
    },
    async updateController(id: string, settings: MutableControllerCloudSettings): Promise<void> {
        const body = JSON.stringify(MutableControllerCloudSettingsSchema.parse(settings));
        await request(`/controllers/${encodeURIComponent(id)}`, { method: "PUT", body });
    },
    async deleteController(id: string): Promise<void> {
        await request(`/controllers/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    async getGuiding(): Promise<DataAirQuality> {
        return DataAirQualitySchema.parse(await (await request("/data/guiding")).json());
    },
    async getDataForTime(untilTimeStamp: string, segments: number): Promise<DataAirQualityForTime[]> {
        const p = new URLSearchParams({ untilTimeStamp, segments: String(segments) });
        const res = await request(`/data/forTime?${p}`);
        return z.array(DataAirQualityForTimeSchema).parse(await res.json());
    },
};
