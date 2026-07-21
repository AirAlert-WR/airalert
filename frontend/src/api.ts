import { z } from "zod";
import {
    type DataAirQuality,
    type DataAirQualityForTime,
    DataAirQualityForTimeSchema,
    DataAirQualitySchema,
    type Device,
    DeviceSchema,
    type MutableSlotSettings,
    MutableSlotSettingsSchema,
    type Slot,
    SlotSchema,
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

/**
 * Typed REST client for the registration model. Physical **devices** self-register
 * over MQTT; an operator assigns them to logical **slots**. Responses are
 * validated with the shared Zod schemas.
 */
export const api = {
    // --- Devices (physical, self-registered) ---
    async listDevices(): Promise<Device[]> {
        return z.array(DeviceSchema).parse(await (await request("/devices")).json());
    },

    // --- Slots (logical configuration) ---
    async listSlots(): Promise<Slot[]> {
        return z.array(SlotSchema).parse(await (await request("/slots")).json());
    },
    async createSlot(settings: MutableSlotSettings): Promise<{ id: string }> {
        const body = JSON.stringify(MutableSlotSettingsSchema.parse(settings));
        return await (await request("/slots", { method: "POST", body })).json();
    },
    async updateSlot(id: string, settings: MutableSlotSettings): Promise<void> {
        const body = JSON.stringify(MutableSlotSettingsSchema.parse(settings));
        await request(`/slots/${encodeURIComponent(id)}`, { method: "PUT", body });
    },
    async deleteSlot(id: string): Promise<void> {
        await request(`/slots/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    /** Assign (or, with `null`, clear) the device that fills a slot. */
    async assignDevice(slotId: string, deviceId: string | null): Promise<void> {
        const body = JSON.stringify({ deviceId });
        await request(`/slots/${encodeURIComponent(slotId)}/assign`, { method: "POST", body });
    },

    /**
     * Download the shared broker-bootstrap `config.toml` every device flashes.
     * Fetched with the auth token, then handed to the browser as a file.
     */
    async downloadBootstrapConfig(): Promise<void> {
        const res = await request("/config/bootstrap");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "config.toml";
        a.click();
        URL.revokeObjectURL(url);
    },

    // --- Data ---
    async getGuiding(): Promise<DataAirQuality> {
        return DataAirQualitySchema.parse(await (await request("/data/guiding")).json());
    },
    async getDataForTime(untilTimeStamp: string, segments: number): Promise<DataAirQualityForTime[]> {
        const p = new URLSearchParams({ untilTimeStamp, segments: String(segments) });
        const res = await request(`/data/forTime?${p}`);
        return z.array(DataAirQualityForTimeSchema).parse(await res.json());
    },
};
